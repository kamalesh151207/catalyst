import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';
import { logActivity } from '../../services/audit.service.js';
import { AppError } from '../../utils/errors.js';
import {
  ensureOrgUploadDir,
  processDocumentPipeline,
  validateUploadedFile,
} from './documents.service.js';

const router = Router();
router.use(requireAuth, requireOrganization);

const storage = multer.diskStorage({
  destination: async (req, _file, cb) => {
    try {
      const dir = await ensureOrgUploadDir(req.auth!.activeOrganizationId!, env.uploadDir);
      cb(null, dir);
    } catch (err) {
      cb(err as Error, env.uploadDir);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: env.maxFileSizeBytes,
    files: 10,
  },
});

const manualSchema = z.object({
  title: z.string().trim().min(2).max(255),
  content: z.string().trim().min(10, 'Content must be at least 10 characters.'),
  projectId: z.string().uuid().optional().nullable(),
  category: z.string().trim().max(80).optional().default('meeting_transcript'),
  sourceType: z.enum(['transcript', 'manual']).optional().default('manual'),
  documentDate: z.string().optional(),
});

router.post(
  '/upload',
  upload.array('files', 10),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.activeOrganizationId!;
      const userId = req.auth!.userId;
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const projectId =
        typeof req.body.projectId === 'string' && req.body.projectId.trim()
          ? req.body.projectId.trim()
          : null;
      const category =
        typeof req.body.category === 'string' && req.body.category.trim()
          ? req.body.category.trim()
          : 'general';
      const sourceType =
        req.body.sourceType === 'transcript' || req.body.sourceType === 'manual'
          ? req.body.sourceType
          : 'upload';
      const documentDate = req.body.documentDate
        ? new Date(req.body.documentDate)
        : new Date();

      if (projectId) {
        const projCheck = await queryOrg(
          orgId,
          `SELECT id FROM projects WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
          [projectId, orgId]
        );
        if (projCheck.rows.length === 0) {
          throw new AppError(404, 'PROJECT_NOT_FOUND', 'Selected project does not belong to this organization.');
        }
      }

      // Support manual/transcript JSON body when no multipart files are present
      if (files.length === 0 && typeof req.body.content === 'string') {
        const parsed = manualSchema.parse({
          title: req.body.title,
          content: req.body.content,
          projectId,
          category,
          sourceType: req.body.sourceType || 'manual',
          documentDate: req.body.documentDate,
        });

        const docRes = await queryOrg<{ id: string }>(
          orgId,
          `INSERT INTO documents
             (organization_id, project_id, uploaded_by, title, original_filename, mime_type,
              file_extension, file_size_bytes, category, source_type, processing_status, document_date)
           VALUES ($1, $2, $3, $4, $5, 'text/plain', 'txt', $6, $7, $8, 'pending', $9)
           RETURNING id`,
          [
            orgId,
            parsed.projectId ?? null,
            userId,
            parsed.title,
            `${parsed.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
            Buffer.byteLength(parsed.content, 'utf8'),
            parsed.category,
            parsed.sourceType,
            documentDate,
          ]
        );
        const docId = docRes.rows[0].id;

        await processDocumentPipeline({
          organizationId: orgId,
          documentId: docId,
          rawTextInput: parsed.content,
          extension: 'txt',
        });

        const finalDoc = await queryOrg(
          orgId,
          `SELECT * FROM documents WHERE id = $1 AND organization_id = $2`,
          [docId, orgId]
        );

        await logActivity({
          organizationId: orgId,
          userId,
          action: 'document.ingest_manual',
          entityType: 'document',
          entityId: docId,
          summary: `Ingested ${parsed.sourceType} "${parsed.title}"`,
          ipAddress: req.ip || '',
        });

        res.status(201).json({ success: true, data: { documents: finalDoc.rows } });
        return;
      }

      if (files.length === 0) {
        throw new AppError(400, 'NO_FILES', 'Select at least one PDF, DOCX, or TXT file to upload.');
      }

      const results = [];
      for (const file of files) {
        let ext: string;
        try {
          ext = validateUploadedFile(file);
        } catch (validationErr) {
          await fs.unlink(file.path).catch(() => {});
          throw validationErr;
        }

        const customTitle =
          files.length === 1 && typeof req.body.title === 'string' && req.body.title.trim()
            ? req.body.title.trim()
            : path.basename(file.originalname, path.extname(file.originalname));

        const docRes = await queryOrg<{ id: string }>(
          orgId,
          `INSERT INTO documents
             (organization_id, project_id, uploaded_by, title, original_filename, storage_path,
              mime_type, file_extension, file_size_bytes, category, source_type, processing_status, document_date)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending', $12)
           RETURNING id`,
          [
            orgId,
            projectId,
            userId,
            customTitle,
            file.originalname,
            file.path,
            file.mimetype,
            ext,
            file.size,
            category,
            sourceType,
            documentDate,
          ]
        );
        const docId = docRes.rows[0].id;

        try {
          await processDocumentPipeline({
            organizationId: orgId,
            documentId: docId,
            filePath: file.path,
            extension: ext,
          });
        } catch {
          // Document stays marked 'failed' in DB with processing_error; return full list
        }

        const updatedRes = await queryOrg(
          orgId,
          `SELECT id, organization_id, project_id, title, original_filename, mime_type,
                  file_extension, file_size_bytes, category, source_type, detected_language,
                  processing_status, extraction_status, processing_error, page_count, chunk_count,
                  metadata, is_sample, document_date, created_at
           FROM documents WHERE id = $1 AND organization_id = $2`,
          [docId, orgId]
        );
        results.push(updatedRes.rows[0]);

        await logActivity({
          organizationId: orgId,
          userId,
          action: 'document.upload',
          entityType: 'document',
          entityId: docId,
          summary: `Uploaded document "${customTitle}" (${ext.toUpperCase()})`,
          ipAddress: req.ip || '',
        });
      }

      res.status(201).json({ success: true, data: { documents: results } });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate.trim() : '';
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate.trim() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));
    const offset = (page - 1) * limit;

    const conditions = ['d.organization_id = $1', 'd.deleted_at IS NULL'];
    const params: unknown[] = [orgId];
    let pIdx = 2;
    let orderExpr = 'd.created_at DESC';

    if (search) {
      const tokens = search
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 1)
        .slice(0, 6);

      const fullPattern = `%${search}%`;
      const fullParamIdx = pIdx++;
      params.push(fullPattern);

      const tokenClauses: string[] = [];
      const scoreTerms: string[] = [
        `(CASE WHEN d.title ILIKE $${fullParamIdx} THEN 10 ELSE 0 END)`,
        `(CASE WHEN d.original_filename ILIKE $${fullParamIdx} THEN 8 ELSE 0 END)`,
        `(CASE WHEN d.raw_text ILIKE $${fullParamIdx} THEN 6 ELSE 0 END)`,
      ];

      for (const tok of tokens) {
        const idx = pIdx++;
        params.push(`%${tok}%`);
        const singleMatch = `(d.title ILIKE $${idx} OR d.original_filename ILIKE $${idx} OR d.category ILIKE $${idx} OR d.raw_text ILIKE $${idx} OR COALESCE(p.name, '') ILIKE $${idx} OR EXISTS (SELECT 1 FROM document_chunks dc WHERE dc.document_id = d.id AND dc.content ILIKE $${idx}))`;
        tokenClauses.push(singleMatch);
        scoreTerms.push(`(CASE WHEN ${singleMatch} THEN 2 ELSE 0 END)`);
      }

      conditions.push(`(${tokenClauses.join(' OR ')})`);
      orderExpr = `(${scoreTerms.join(' + ')}) DESC, d.created_at DESC`;
    }
    if (category) {
      conditions.push(`d.category = $${pIdx}`);
      params.push(category);
      pIdx++;
    }
    if (projectId) {
      conditions.push(`d.project_id = $${pIdx}`);
      params.push(projectId);
      pIdx++;
    }
    if (status) {
      conditions.push(`d.processing_status = $${pIdx}`);
      params.push(status);
      pIdx++;
    }
    if (fromDate) {
      conditions.push(`d.created_at >= $${pIdx}::timestamptz`);
      params.push(fromDate);
      pIdx++;
    }
    if (toDate) {
      conditions.push(`d.created_at <= $${pIdx}::timestamptz`);
      params.push(toDate);
      pIdx++;
    }

    const whereClause = conditions.join(' AND ');

    const countRes = await queryOrg<{ total: number }>(
      orgId,
      `SELECT COUNT(*)::int AS total
       FROM documents d
       LEFT JOIN projects p ON p.id = d.project_id
       WHERE ${whereClause}`,
      params
    );

    const rowsRes = await queryOrg(
      orgId,
      `SELECT d.id, d.organization_id, d.project_id, p.name AS project_name, p.code AS project_code,
              d.uploaded_by, u.full_name AS uploaded_by_name,
              d.title, d.original_filename, d.mime_type, d.file_extension, d.file_size_bytes,
              d.category, d.source_type, d.detected_language, d.processing_status,
              d.extraction_status, d.processing_error, d.page_count, d.chunk_count,
              d.metadata, d.is_sample, d.document_date, d.created_at, d.updated_at
       FROM documents d
       LEFT JOIN projects p ON p.id = d.project_id
       LEFT JOIN users u ON u.id = d.uploaded_by
       WHERE ${whereClause}
       ORDER BY ${orderExpr}
       LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
      [...params, limit, offset]
    );

    res.status(200).json({
      success: true,
      data: {
        documents: rowsRes.rows,
        pagination: {
          page,
          limit,
          total: countRes.rows[0]?.total ?? 0,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const docId = String(req.params.id);

    const docRes = await queryOrg(
      orgId,
      `SELECT d.*, p.name AS project_name, p.code AS project_code, u.full_name AS uploaded_by_name
       FROM documents d
       LEFT JOIN projects p ON p.id = d.project_id
       LEFT JOIN users u ON u.id = d.uploaded_by
       WHERE d.id = $1 AND d.organization_id = $2 AND d.deleted_at IS NULL`,
      [docId, orgId]
    );
    const doc = docRes.rows[0];
    if (!doc) {
      throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found in your organization.');
    }

    const chunksRes = await queryOrg(
      orgId,
      `SELECT id, chunk_index, page_number, section_title, content, token_count, language_code, created_at
       FROM document_chunks
       WHERE document_id = $1 AND organization_id = $2
       ORDER BY chunk_index ASC`,
      [docId, orgId]
    );

    // Strip internal absolute storage_path before returning to client
    const { storage_path: _hiddenPath, ...safeDoc } = doc;
    res.status(200).json({
      success: true,
      data: {
        document: { ...safeDoc, hasOriginalFile: Boolean(_hiddenPath) },
        chunks: chunksRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reprocess', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const docId = String(req.params.id);

    const docRes = await queryOrg<{
      id: string;
      storage_path: string | null;
      raw_text: string;
      file_extension: string;
      title: string;
    }>(
      orgId,
      `SELECT id, storage_path, raw_text, file_extension, title
       FROM documents WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
      [docId, orgId]
    );
    const doc = docRes.rows[0];
    if (!doc) {
      throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
    }

    let fileExists = false;
    if (doc.storage_path) {
      fileExists = await fs
        .access(doc.storage_path)
        .then(() => true)
        .catch(() => false);
    }

    const stats = await processDocumentPipeline({
      organizationId: orgId,
      documentId: doc.id,
      filePath: fileExists ? doc.storage_path : null,
      rawTextInput: fileExists ? undefined : doc.raw_text,
      extension: doc.file_extension,
    });

    await logActivity({
      organizationId: orgId,
      userId: req.auth!.userId,
      action: 'document.reprocess',
      entityType: 'document',
      entityId: doc.id,
      summary: `Reprocessed document "${doc.title}"`,
      ipAddress: req.ip || '',
    });

    res.status(200).json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const docId = String(req.params.id);

    const docRes = await queryOrg<{ id: string; uploaded_by: string | null; title: string }>(
      orgId,
      `SELECT id, uploaded_by, title FROM documents
       WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
      [docId, orgId]
    );
    const doc = docRes.rows[0];
    if (!doc) {
      throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
    }

    const canDelete =
      req.auth!.activeRole === 'ADMIN' ||
      req.auth!.activeRole === 'MANAGER' ||
      doc.uploaded_by === req.auth!.userId;

    if (!canDelete) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Admins, Managers, or the document uploader can delete this document.'
      );
    }

    await queryOrg(
      orgId,
      `UPDATE documents SET deleted_at = NOW() WHERE id = $1 AND organization_id = $2`,
      [docId, orgId]
    );

    await logActivity({
      organizationId: orgId,
      userId: req.auth!.userId,
      action: 'document.delete',
      entityType: 'document',
      entityId: docId,
      summary: `Deleted document "${doc.title}"`,
      ipAddress: req.ip || '',
    });

    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

export default router;

