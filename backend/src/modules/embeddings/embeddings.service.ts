import { env, isGeminiConfigured } from '../../config/env.js';
import { hasPgVector, pool, queryOrg } from '../../database/pool.js';
import {
  generateGeminiEmbedding,
  getGeminiClient,
} from '../../services/gemini.service.js';

export { getGeminiClient };

export async function generateEmbedding(text: string): Promise<{
  vector: number[];
  modelName: string;
} | null> {
  return generateGeminiEmbedding(text);
}

export async function storeChunkEmbeddings(params: {
  organizationId: string;
  documentId: string;
  chunks: Array<{ id: string; content: string }>;
}): Promise<{ embeddedCount: number; skippedReason?: string }> {
  if (!isGeminiConfigured()) {
    return {
      embeddedCount: 0,
      skippedReason: 'GEMINI_API_KEY is not configured; lexical FTS indexing completed.',
    };
  }

  const pgvectorEnabled = await hasPgVector();
  let embeddedCount = 0;

  for (const chunk of params.chunks) {
    const res = await generateEmbedding(chunk.content);
    if (!res) continue;

    if (pgvectorEnabled) {
      const vecLiteral = `[${res.vector.join(',')}]`;
      await queryOrg(
        params.organizationId,
        `INSERT INTO embeddings (organization_id, chunk_id, document_id, model_name, dimensions, embedding_array, embedding_vector)
         VALUES ($1, $2, $3, $4, $5, $6::real[], $7::vector)
         ON CONFLICT (chunk_id) DO UPDATE SET
           model_name = EXCLUDED.model_name,
           dimensions = EXCLUDED.dimensions,
           embedding_array = EXCLUDED.embedding_array,
           embedding_vector = EXCLUDED.embedding_vector`,
        [
          params.organizationId,
          chunk.id,
          params.documentId,
          res.modelName,
          res.vector.length,
          res.vector,
          vecLiteral,
        ]
      );
    } else {
      await queryOrg(
        params.organizationId,
        `INSERT INTO embeddings (organization_id, chunk_id, document_id, model_name, dimensions, embedding_array)
         VALUES ($1, $2, $3, $4, $5, $6::real[])
         ON CONFLICT (chunk_id) DO UPDATE SET
           model_name = EXCLUDED.model_name,
           dimensions = EXCLUDED.dimensions,
           embedding_array = EXCLUDED.embedding_array`,
        [
          params.organizationId,
          chunk.id,
          params.documentId,
          res.modelName,
          res.vector.length,
          res.vector,
        ]
      );
    }
    embeddedCount++;
  }

  return { embeddedCount };
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  projectId: string | null;
  projectName: string | null;
  category: string;
  documentDate: string;
  detectedLanguage: string;
  pageNumber: number;
  sectionTitle: string | null;
  content: string;
  score: number;
  isSample: boolean;
  retrievalMethod: 'pgvector' | 'sql_cosine' | 'lexical_fts';
}

export async function searchAuthorizedChunks(params: {
  organizationId: string;
  queryText: string;
  limit?: number;
  excludeDocumentId?: string;
}): Promise<{
  chunks: RetrievedChunk[];
  searchMode: 'semantic_vector' | 'lexical_fts_only';
}> {
  const limit = Math.min(25, Math.max(1, params.limit ?? 8));

  // Try semantic vector retrieval when Gemini is configured and embeddings exist
  if (isGeminiConfigured()) {
    try {
      const embCountRes = await pool.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM embeddings WHERE organization_id = $1`,
        [params.organizationId]
      );

      if ((embCountRes.rows[0]?.count ?? 0) > 0) {
        const queryEmb = await generateEmbedding(params.queryText);
        if (queryEmb) {
          const pgvectorEnabled = await hasPgVector();
          if (pgvectorEnabled) {
            const vecLiteral = `[${queryEmb.vector.join(',')}]`;
            const res = await queryOrg<{
              chunk_id: string;
              document_id: string;
              title: string;
              original_filename: string;
              project_id: string | null;
              project_name: string | null;
              category: string;
              document_date: string;
              detected_language: string;
              page_number: number;
              section_title: string | null;
              content: string;
              is_sample: boolean;
              score: number;
            }>(
              params.organizationId,
              `SELECT dc.id AS chunk_id, d.id AS document_id, d.title, d.original_filename,
                      d.project_id, p.name AS project_name, d.category, d.document_date::text,
                      d.detected_language, dc.page_number, dc.section_title, dc.content,
                      d.is_sample,
                      (1 - (e.embedding_vector <=> $2::vector))::float8 AS score
               FROM embeddings e
               JOIN document_chunks dc ON dc.id = e.chunk_id
               JOIN documents d ON d.id = dc.document_id
               LEFT JOIN projects p ON p.id = d.project_id
               WHERE e.organization_id = $1
                 AND d.deleted_at IS NULL
                 AND d.processing_status = 'completed'
                 AND ($3::uuid IS NULL OR d.id <> $3::uuid)
                 AND e.embedding_vector IS NOT NULL
               ORDER BY e.embedding_vector <=> $2::vector ASC
               LIMIT $4`,
              [params.organizationId, vecLiteral, params.excludeDocumentId ?? null, limit]
            );

            if (res.rows.length > 0) {
              return {
                searchMode: 'semantic_vector',
                chunks: res.rows.map((r) => ({
                  chunkId: r.chunk_id,
                  documentId: r.document_id,
                  documentTitle: r.title,
                  originalFilename: r.original_filename,
                  projectId: r.project_id,
                  projectName: r.project_name,
                  category: r.category,
                  documentDate: r.document_date,
                  detectedLanguage: r.detected_language,
                  pageNumber: r.page_number,
                  sectionTitle: r.section_title,
                  content: r.content,
                  score: Number(r.score.toFixed(4)),
                  isSample: r.is_sample,
                  retrievalMethod: 'pgvector',
                })),
              };
            }
          } else {
            const res = await queryOrg<{
              chunk_id: string;
              document_id: string;
              title: string;
              original_filename: string;
              project_id: string | null;
              project_name: string | null;
              category: string;
              document_date: string;
              detected_language: string;
              page_number: number;
              section_title: string | null;
              content: string;
              is_sample: boolean;
              score: number;
            }>(
              params.organizationId,
              `SELECT dc.id AS chunk_id, d.id AS document_id, d.title, d.original_filename,
                      d.project_id, p.name AS project_name, d.category, d.document_date::text,
                      d.detected_language, dc.page_number, dc.section_title, dc.content,
                      d.is_sample,
                      echo_cosine_similarity(e.embedding_array, $2::real[]) AS score
               FROM embeddings e
               JOIN document_chunks dc ON dc.id = e.chunk_id
               JOIN documents d ON d.id = dc.document_id
               LEFT JOIN projects p ON p.id = d.project_id
               WHERE e.organization_id = $1
                 AND d.deleted_at IS NULL
                 AND d.processing_status = 'completed'
                 AND ($3::uuid IS NULL OR d.id <> $3::uuid)
               ORDER BY score DESC
               LIMIT $4`,
              [params.organizationId, queryEmb.vector, params.excludeDocumentId ?? null, limit]
            );

            if (res.rows.length > 0) {
              return {
                searchMode: 'semantic_vector',
                chunks: res.rows.map((r) => ({
                  chunkId: r.chunk_id,
                  documentId: r.document_id,
                  documentTitle: r.title,
                  originalFilename: r.original_filename,
                  projectId: r.project_id,
                  projectName: r.project_name,
                  category: r.category,
                  documentDate: r.document_date,
                  detectedLanguage: r.detected_language,
                  pageNumber: r.page_number,
                  sectionTitle: r.section_title,
                  content: r.content,
                  score: Number(r.score.toFixed(4)),
                  isSample: r.is_sample,
                  retrievalMethod: 'sql_cosine',
                })),
              };
            }
          }
        }
      }
    } catch (err) {
      console.error('[Embeddings] Vector search fallback to FTS:', err instanceof Error ? err.message : err);
    }
  }

  // Fallback: PostgreSQL Full-Text Search + ILIKE term match on real database chunks
  const tokens = params.queryText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 8);

  const tsQuery = tokens.join(' | ') || params.queryText;
  const ilikePattern = tokens[0] ? `%${tokens[0]}%` : `%${params.queryText.slice(0, 40)}%`;

  const ftsRes = await queryOrg<{
    chunk_id: string;
    document_id: string;
    title: string;
    original_filename: string;
    project_id: string | null;
    project_name: string | null;
    category: string;
    document_date: string;
    detected_language: string;
    page_number: number;
    section_title: string | null;
    content: string;
    is_sample: boolean;
    score: number;
  }>(
    params.organizationId,
    `SELECT dc.id AS chunk_id, d.id AS document_id, d.title, d.original_filename,
            d.project_id, p.name AS project_name, d.category, d.document_date::text,
            d.detected_language, dc.page_number, dc.section_title, dc.content,
            d.is_sample,
            GREATEST(
              ts_rank_cd(to_tsvector('simple', dc.content || ' ' || d.title), to_tsquery('simple', regexp_replace($2, '[^\\w\\s|]', '', 'g'))),
              CASE WHEN dc.content ILIKE $3 OR d.title ILIKE $3 THEN 0.25 ELSE 0.0 END
            )::float8 AS score
     FROM document_chunks dc
     JOIN documents d ON d.id = dc.document_id
     LEFT JOIN projects p ON p.id = d.project_id
     WHERE dc.organization_id = $1
       AND d.deleted_at IS NULL
       AND d.processing_status = 'completed'
       AND ($4::uuid IS NULL OR d.id <> $4::uuid)
       AND (
         to_tsvector('simple', dc.content || ' ' || d.title) @@ to_tsquery('simple', regexp_replace($2, '[^\\w\\s|]', '', 'g'))
         OR dc.content ILIKE $3
         OR d.title ILIKE $3
       )
     ORDER BY score DESC, d.document_date DESC
     LIMIT $5`,
    [params.organizationId, tsQuery || 'echo', ilikePattern, params.excludeDocumentId ?? null, limit]
  );

  return {
    searchMode: 'lexical_fts_only',
    chunks: ftsRes.rows.map((r) => ({
      chunkId: r.chunk_id,
      documentId: r.document_id,
      documentTitle: r.title,
      originalFilename: r.original_filename,
      projectId: r.project_id,
      projectName: r.project_name,
      category: r.category,
      documentDate: r.document_date,
      detectedLanguage: r.detected_language,
      pageNumber: r.page_number,
      sectionTitle: r.section_title,
      content: r.content,
      score: Number(r.score.toFixed(4)),
      isSample: r.is_sample,
      retrievalMethod: 'lexical_fts',
    })),
  };
}

