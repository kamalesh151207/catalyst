import { Router, Request, Response, NextFunction } from 'express';
import { isGeminiConfigured } from '../../config/env.js';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';
import { logActivity } from '../../services/audit.service.js';
import { AppError } from '../../utils/errors.js';
import { searchAuthorizedChunks } from '../embeddings/embeddings.service.js';

const router = Router();
router.use(requireAuth, requireOrganization);

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));
    const rows = await queryOrg(
      orgId,
      `SELECT dc.id, dc.document_id, d.title AS document_title, d.category, d.detected_language,
              d.is_sample, d.document_date, dc.page_number, dc.section_title, dc.content, dc.token_count,
              p.name AS project_name
       FROM document_chunks dc
       JOIN documents d ON d.id = dc.document_id
       LEFT JOIN projects p ON p.id = d.project_id
       WHERE dc.organization_id = $1 AND d.deleted_at IS NULL
       ORDER BY d.document_date DESC, dc.chunk_index ASC
       LIMIT $2`,
      [orgId, limit]
    );
    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limit = Math.min(25, Math.max(1, Number.parseInt(String(req.query.limit || '10'), 10) || 10));

    if (!q) {
      throw new AppError(400, 'EMPTY_QUERY', 'Search query parameter "q" is required.');
    }

    const result = await searchAuthorizedChunks({
      organizationId: orgId,
      queryText: q,
      limit,
    });

    await logActivity({
      organizationId: orgId,
      userId: req.auth!.userId,
      action: 'knowledge.search',
      entityType: 'search',
      summary: `Searched knowledge for "${q.slice(0, 80)}"`,
      metadata: { query: q.slice(0, 120), resultCount: result.chunks.length },
      ipAddress: req.ip || '',
    });

    res.status(200).json({
      success: true,
      data: {
        query: q,
        searchMode: result.searchMode,
        geminiConfigured: isGeminiConfigured(),
        results: result.chunks,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const resRow = await queryOrg(
      orgId,
      `SELECT dc.*, d.title AS document_title, d.original_filename, d.document_date, d.is_sample
       FROM document_chunks dc
       JOIN documents d ON d.id = dc.document_id
       WHERE dc.id = $1 AND dc.organization_id = $2 AND d.deleted_at IS NULL`,
      [String(req.params.id), orgId]
    );
    if (!resRow.rows[0]) {
      throw new AppError(404, 'KNOWLEDGE_NOT_FOUND', 'Knowledge unit not found.');
    }
    res.status(200).json({ success: true, data: resRow.rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;

