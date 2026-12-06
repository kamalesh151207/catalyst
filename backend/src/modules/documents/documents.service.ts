import fs from 'node:fs/promises';
import path from 'node:path';
import { queryOrg, withTransaction } from '../../database/pool.js';
import { logActivity } from '../../services/audit.service.js';
import { AppError } from '../../utils/errors.js';
import { storeChunkEmbeddings } from '../embeddings/embeddings.service.js';
import { extractDocumentContent } from '../extraction/extraction.service.js';

export async function processDocumentPipeline(params: {
  organizationId: string;
  documentId: string;
  filePath?: string | null;
  rawTextInput?: string;
  extension: string;
}): Promise<{ chunkCount: number; embeddedCount: number; detectedLanguage: string }> {
  await queryOrg(
    params.organizationId,
    `UPDATE documents SET processing_status = 'processing', processing_error = NULL
     WHERE id = $1 AND organization_id = $2`,
    [params.documentId, params.organizationId]
  );

  try {
    const extraction = await extractDocumentContent({
      filePath: params.filePath,
      rawTextInput: params.rawTextInput,
      extension: params.extension,
    });

    const insertedChunks = await withTransaction(async (client) => {
      // Remove previous chunks if reprocessing
      await client.query(`DELETE FROM document_chunks WHERE document_id = $1 AND organization_id = $2`, [
        params.documentId,
        params.organizationId,
      ]);

      const created: Array<{ id: string; content: string }> = [];
      for (const c of extraction.chunks) {
        const res = await client.query<{ id: string }>(
          `INSERT INTO document_chunks
             (organization_id, document_id, chunk_index, page_number, section_title, content, token_count, language_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [
            params.organizationId,
            params.documentId,
            c.chunkIndex,
            c.pageNumber,
            c.sectionTitle,
            c.content,
            c.tokenCount,
            c.languageCode,
          ]
        );
        created.push({ id: res.rows[0].id, content: c.content });
      }
      return created;
    }, params.organizationId);

    const embResult = await storeChunkEmbeddings({
      organizationId: params.organizationId,
      documentId: params.documentId,
      chunks: insertedChunks,
    });

    const extractionStatus =
      embResult.embeddedCount > 0 ? 'extracted_and_embedded' : 'extracted_lexical_only';

    await queryOrg(
      params.organizationId,
      `UPDATE documents
       SET processing_status = 'completed',
           extraction_status = $1,
           detected_language = $2,
           page_count = $3,
           chunk_count = $4,
           raw_text = $5,
           metadata = metadata || $6::jsonb
       WHERE id = $7 AND organization_id = $8`,
      [
        extractionStatus,
        extraction.detectedLanguage,
        extraction.pageCount,
        insertedChunks.length,
        extraction.rawText,
        JSON.stringify({
          embeddedChunks: embResult.embeddedCount,
          ...(embResult.skippedReason ? { embeddingNotice: embResult.skippedReason } : {}),
        }),
        params.documentId,
        params.organizationId,
      ]
    );

    // Sync Knowledge Graph links for this document
    const docMetaRes = await queryOrg<{
      title: string;
      project_id: string | null;
      uploaded_by: string | null;
    }>(
      params.organizationId,
      `SELECT title, project_id, uploaded_by FROM documents WHERE id = $1 AND organization_id = $2`,
      [params.documentId, params.organizationId]
    );
    const docMeta = docMetaRes.rows[0];
    if (docMeta) {
      if (docMeta.project_id) {
        const projRes = await queryOrg<{ name: string }>(
          params.organizationId,
          `SELECT name FROM projects WHERE id = $1 AND organization_id = $2`,
          [docMeta.project_id, params.organizationId]
        );
        if (projRes.rows[0]) {
          await queryOrg(
            params.organizationId,
            `INSERT INTO relationships
               (organization_id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, evidence)
             VALUES ($1, 'document', $2, $3, 'project', $4, $5, 'related_to', 'Document associated with project')`,
            [
              params.organizationId,
              params.documentId,
              docMeta.title,
              docMeta.project_id,
              projRes.rows[0].name,
            ]
          );
        }
      }
      if (docMeta.uploaded_by) {
        const userRes = await queryOrg<{ full_name: string }>(
          params.organizationId,
          `SELECT full_name FROM users WHERE id = $1`,
          [docMeta.uploaded_by]
        );
        if (userRes.rows[0]) {
          await queryOrg(
            params.organizationId,
            `INSERT INTO relationships
               (organization_id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, evidence)
             VALUES ($1, 'document', $2, $3, 'employee', $4, $5, 'created_by', 'Uploaded by team member')`,
            [
              params.organizationId,
              params.documentId,
              docMeta.title,
              docMeta.uploaded_by,
              userRes.rows[0].full_name,
            ]
          );
        }
      }
    }

    return {
      chunkCount: insertedChunks.length,
      embeddedCount: embResult.embeddedCount,
      detectedLanguage: extraction.detectedLanguage,
    };
  } catch (err) {
    const errMessage = err instanceof Error ? err.message : 'Document extraction failed.';
    await queryOrg(
      params.organizationId,
      `UPDATE documents
       SET processing_status = 'failed',
           extraction_status = 'failed',
           processing_error = $1
       WHERE id = $2 AND organization_id = $3`,
      [errMessage, params.documentId, params.organizationId]
    );
    throw err;
  }
}

export async function ensureOrgUploadDir(organizationId: string, baseDir: string): Promise<string> {
  const dir = path.join(baseDir, organizationId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export function validateUploadedFile(file: Express.Multer.File) {
  const allowedExts = new Set(['.pdf', '.docx', '.txt', '.md']);
  const allowedMimes = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown',
    'application/octet-stream',
  ]);
  const ext = path.extname(file.originalname).toLowerCase();
  if (!allowedExts.has(ext)) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      `Unsupported file extension "${ext}". Allowed formats: PDF, DOCX, TXT, MD.`
    );
  }
  if (!allowedMimes.has(file.mimetype)) {
    throw new AppError(
      400,
      'INVALID_MIME_TYPE',
      `Unsupported MIME type "${file.mimetype}".`
    );
  }
  return ext.replace(/^\./, '');
}

