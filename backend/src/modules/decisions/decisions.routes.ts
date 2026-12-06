import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization, requireRole } from '../../middleware/auth.middleware.js';
import { logActivity } from '../../services/audit.service.js';
import { AppError } from '../../utils/errors.js';

const router = Router();
router.use(requireAuth, requireOrganization);

const createDecisionSchema = z.object({
  title: z.string().trim().min(3).max(255),
  summary: z.string().trim().min(5).max(4000),
  reasoning: z.string().trim().max(5000).optional().default(''),
  alternatives: z.array(z.string().trim()).optional().default([]),
  outcome: z.string().trim().max(2000).optional().default(''),
  status: z.enum(['proposed', 'approved', 'superseded', 'deprecated']).optional().default('approved'),
  projectId: z.string().uuid().optional().nullable(),
  documentId: z.string().uuid().optional().nullable(),
  decisionDate: z.string().optional(),
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = ['dec.organization_id = $1', 'dec.deleted_at IS NULL'];
    const params: unknown[] = [orgId];
    let idx = 2;

    if (projectId) {
      conditions.push(`dec.project_id = $${idx++}`);
      params.push(projectId);
    }
    if (status) {
      conditions.push(`dec.status = $${idx++}`);
      params.push(status);
    }
    if (search) {
      conditions.push(`(dec.title ILIKE $${idx} OR dec.summary ILIKE $${idx} OR dec.reasoning ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const rows = await queryOrg(
      orgId,
      `SELECT dec.*, p.name AS project_name, p.code AS project_code,
              d.title AS document_title, d.original_filename,
              u.full_name AS owner_name
       FROM decisions dec
       LEFT JOIN projects p ON p.id = dec.project_id
       LEFT JOIN documents d ON d.id = dec.document_id
       LEFT JOIN users u ON u.id = dec.owner_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY dec.decision_date DESC`,
      params
    );

    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/timeline', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const [events, decisions, docs] = await Promise.all([
      queryOrg(
        orgId,
        `SELECT e.id, 'event' AS item_type, e.title, e.event_type AS subtype, e.description AS summary,
                e.event_date AS occurred_at, p.name AS project_name, e.document_id, e.is_sample
         FROM events e LEFT JOIN projects p ON p.id = e.project_id
         WHERE e.organization_id = $1`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT dec.id, 'decision' AS item_type, dec.title, dec.status AS subtype, dec.summary,
                dec.decision_date AS occurred_at, p.name AS project_name, dec.document_id, dec.is_sample
         FROM decisions dec LEFT JOIN projects p ON p.id = dec.project_id
         WHERE dec.organization_id = $1 AND dec.deleted_at IS NULL`,
        [orgId]
      ),
      queryOrg(
        orgId,
        `SELECT d.id, 'document' AS item_type, d.title, d.category AS subtype,
                LEFT(d.raw_text, 220) AS summary, d.document_date AS occurred_at,
                p.name AS project_name, d.id AS document_id, d.is_sample
         FROM documents d LEFT JOIN projects p ON p.id = d.project_id
         WHERE d.organization_id = $1 AND d.deleted_at IS NULL`,
        [orgId]
      ),
    ]);

    const combined = [...events.rows, ...decisions.rows, ...docs.rows].sort(
      (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
    );

    res.status(200).json({ success: true, data: combined.slice(0, 80) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const row = await queryOrg(
      orgId,
      `SELECT dec.*, p.name AS project_name, d.title AS document_title, u.full_name AS owner_name
       FROM decisions dec
       LEFT JOIN projects p ON p.id = dec.project_id
       LEFT JOIN documents d ON d.id = dec.document_id
       LEFT JOIN users u ON u.id = dec.owner_id
       WHERE dec.id = $1 AND dec.organization_id = $2 AND dec.deleted_at IS NULL`,
      [String(req.params.id), orgId]
    );
    if (!row.rows[0]) {
      throw new AppError(404, 'DECISION_NOT_FOUND', 'Decision record not found.');
    }

    const related = await queryOrg(
      orgId,
      `SELECT id, title, status, decision_date FROM decisions
       WHERE organization_id = $1 AND id <> $2 AND deleted_at IS NULL
         AND ($3::uuid IS NULL OR project_id = $3::uuid)
       ORDER BY decision_date DESC LIMIT 5`,
      [orgId, String(req.params.id), row.rows[0].project_id ?? null]
    );

    res.status(200).json({
      success: true,
      data: { decision: row.rows[0], relatedDecisions: related.rows },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireRole('ADMIN', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createDecisionSchema.parse(req.body);
      const orgId = req.auth!.activeOrganizationId!;
      const created = await queryOrg(
        orgId,
        `INSERT INTO decisions
           (organization_id, project_id, document_id, owner_id, title, summary, reasoning, alternatives, outcome, status, decision_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
         RETURNING *`,
        [
          orgId,
          parsed.projectId ?? null,
          parsed.documentId ?? null,
          req.auth!.userId,
          parsed.title,
          parsed.summary,
          parsed.reasoning,
          JSON.stringify(parsed.alternatives),
          parsed.outcome,
          parsed.status,
          parsed.decisionDate ? new Date(parsed.decisionDate) : new Date(),
        ]
      );

      await logActivity({
        organizationId: orgId,
        userId: req.auth!.userId,
        action: 'decision.create',
        entityType: 'decision',
        entityId: created.rows[0].id,
        summary: `Recorded decision "${parsed.title}"`,
        ipAddress: req.ip || '',
      });

      res.status(201).json({ success: true, data: created.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

