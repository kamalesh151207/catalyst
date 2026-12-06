import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization, requireRole } from '../../middleware/auth.middleware.js';
import { logActivity } from '../../services/audit.service.js';
import { AppError } from '../../utils/errors.js';
import { getGeminiClient } from '../embeddings/embeddings.service.js';

const router = Router();
router.use(requireAuth, requireOrganization);

const resolveSchema = z.object({
  status: z.enum(['acknowledged', 'resolved', 'dismissed']),
  resolutionNotes: z.string().trim().min(3, 'Provide resolution notes explaining how history is preserved.').max(2000),
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conditions = ['c.organization_id = $1'];
    const params: unknown[] = [orgId];
    if (status) {
      conditions.push(`c.status = $2`);
      params.push(status);
    }

    const rows = await queryOrg(
      orgId,
      `SELECT c.*, p.name AS project_name,
              da.title AS source_a_title, da.original_filename AS source_a_filename,
              db.title AS source_b_title, db.original_filename AS source_b_filename,
              u.full_name AS resolved_by_name
       FROM conflicts c
       LEFT JOIN projects p ON p.id = c.project_id
       LEFT JOIN documents da ON da.id = c.source_a_document_id
       LEFT JOIN documents db ON db.id = c.source_b_document_id
       LEFT JOIN users u ON u.id = c.resolved_by
       WHERE ${conditions.join(' AND ')}
       ORDER BY CASE c.status WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 ELSE 2 END, c.created_at DESC`,
      params
    );

    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const row = await queryOrg(
      orgId,
      `SELECT c.*, p.name AS project_name,
              da.title AS source_a_title, db.title AS source_b_title,
              u.full_name AS resolved_by_name
       FROM conflicts c
       LEFT JOIN projects p ON p.id = c.project_id
       LEFT JOIN documents da ON da.id = c.source_a_document_id
       LEFT JOIN documents db ON db.id = c.source_b_document_id
       LEFT JOIN users u ON u.id = c.resolved_by
       WHERE c.id = $1 AND c.organization_id = $2`,
      [String(req.params.id), orgId]
    );
    if (!row.rows[0]) {
      throw new AppError(404, 'CONFLICT_NOT_FOUND', 'Conflict record not found.');
    }
    res.status(200).json({ success: true, data: row.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post('/scan', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const ai = getGeminiClient();
    if (!ai) {
      throw new AppError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'GEMINI_API_KEY is required on the backend to run AI-assisted contradiction detection.'
      );
    }

    const docsRes = await queryOrg<{
      id: string;
      title: string;
      project_id: string | null;
      document_date: string;
      raw_text: string;
    }>(
      orgId,
      `SELECT id, title, project_id, document_date::text, LEFT(raw_text, 1500) AS raw_text
       FROM documents
       WHERE organization_id = $1 AND deleted_at IS NULL AND processing_status = 'completed'
       ORDER BY document_date DESC LIMIT 12`,
      [orgId]
    );

    if (docsRes.rows.length < 2) {
      res.status(200).json({
        success: true,
        data: { detected: [], message: 'At least 2 completed documents are needed to compare for conflicts.' },
      });
      return;
    }

    const docSummary = docsRes.rows
      .map((d, i) => `[Doc ${i}] id=${d.id} | title="${d.title}" | date=${d.document_date.slice(0, 10)}\n${d.raw_text}`)
      .join('\n\n---\n\n');

    const gemRes = await ai.models.generateContent({
      model: env.geminiChatModel,
      contents: `Compare these organizational documents and identify ONLY genuine contradictions (conflicting dates, conflicting technical requirements, contradictory decisions, or outdated status). Never invent conflicts. Return JSON array: [{"conflictType":"date_mismatch"|"requirement_conflict"|"contradictory_decision"|"outdated_info"|"status_inconsistency","title":string,"docAIndex":number,"statementA":string,"docBIndex":number,"statementB":string,"explanation":string,"severity":"low"|"medium"|"high"|"critical"}]\n\nDocuments:\n${docSummary}`,
    });

    const raw = gemRes.text?.trim() || '[]';
    const arrMatch = raw.match(/\[[\s\S]*\]/);
    const parsedList = arrMatch ? (JSON.parse(arrMatch[0]) as Array<Record<string, unknown>>) : [];

    const created = [];
    for (const item of parsedList.slice(0, 5)) {
      const docA = docsRes.rows[Number(item.docAIndex)];
      const docB = docsRes.rows[Number(item.docBIndex)];
      if (!docA || !docB || docA.id === docB.id) continue;

      const inserted = await queryOrg(
        orgId,
        `INSERT INTO conflicts
           (organization_id, project_id, conflict_type, title, statement_a, source_a_document_id, source_a_date,
            statement_b, source_b_document_id, source_b_date, explanation, severity, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'open')
         RETURNING *`,
        [
          orgId,
          docA.project_id ?? docB.project_id,
          String(item.conflictType || 'requirement_conflict'),
          String(item.title || 'Detected Document Inconsistency').slice(0, 240),
          String(item.statementA || ''),
          docA.id,
          docA.document_date,
          String(item.statementB || ''),
          docB.id,
          docB.document_date,
          String(item.explanation || ''),
          ['low', 'medium', 'high', 'critical'].includes(String(item.severity))
            ? String(item.severity)
            : 'medium',
        ]
      );
      created.push(inserted.rows[0]);
    }

    res.status(200).json({ success: true, data: { detected: created } });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/resolve',
  requireRole('ADMIN', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = resolveSchema.parse(req.body);
      const orgId = req.auth!.activeOrganizationId!;
      const conflictId = String(req.params.id);

      const updated = await queryOrg(
        orgId,
        `UPDATE conflicts
         SET status = $1,
             resolution_notes = $2,
             resolved_by = $3,
             resolved_at = NOW()
         WHERE id = $4 AND organization_id = $5
         RETURNING *`,
        [parsed.status, parsed.resolutionNotes, req.auth!.userId, conflictId, orgId]
      );
      if (!updated.rows[0]) {
        throw new AppError(404, 'CONFLICT_NOT_FOUND', 'Conflict record not found.');
      }

      await logActivity({
        organizationId: orgId,
        userId: req.auth!.userId,
        action: 'conflict.resolve',
        entityType: 'conflict',
        entityId: conflictId,
        summary: `Marked conflict "${updated.rows[0].title}" as ${parsed.status} (history preserved)`,
        ipAddress: req.ip || '',
      });

      res.status(200).json({ success: true, data: updated.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

