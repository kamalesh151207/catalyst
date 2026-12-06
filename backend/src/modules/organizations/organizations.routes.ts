import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../../database/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.middleware.js';
import { logActivity } from '../../services/audit.service.js';
import { generateSecureToken, slugify } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

const router = Router();
router.use(requireAuth);

const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().max(1000).optional().default(''),
  industry: z.string().trim().max(120).optional().default(''),
});

const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(180).optional(),
  description: z.string().trim().max(1000).optional(),
  industry: z.string().trim().max(120).optional(),
  settings: z.record(z.unknown()).optional(),
});

const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(180),
  code: z.string().trim().min(2).max(32).toUpperCase(),
  description: z.string().trim().max(2000).optional().default(''),
  status: z.enum(['active', 'archived', 'completed']).optional().default('active'),
});

router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createOrgSchema.parse(req.body);
    const userId = req.auth!.userId;
    const slug = `${slugify(parsed.name)}-${generateSecureToken(3)}`;

    const org = await withTransaction(async (client) => {
      const orgRes = await client.query(
        `INSERT INTO organizations (name, slug, description, industry, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, slug, description, industry, settings, created_at`,
        [parsed.name, slug, parsed.description, parsed.industry, userId]
      );
      const created = orgRes.rows[0];

      await client.query(
        `INSERT INTO organization_members (organization_id, user_id, role, status)
         VALUES ($1, $2, 'ADMIN', 'active')`,
        [created.id, userId]
      );
      await client.query(`UPDATE sessions SET active_organization_id = $1 WHERE id = $2`, [
        created.id,
        req.auth!.sessionId,
      ]);
      return created;
    });

    await logActivity({
      organizationId: org.id,
      userId,
      action: 'organization.create',
      entityType: 'organization',
      entityId: org.id,
      summary: `Created organization ${org.name}`,
      ipAddress: req.ip || '',
    });

    res.status(201).json({ success: true, data: org });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await query(
      `SELECT o.id, o.name, o.slug, o.description, o.industry, o.settings, o.created_at,
              om.role, om.joined_at,
              (SELECT COUNT(*)::int FROM organization_members m2 WHERE m2.organization_id = o.id AND m2.deleted_at IS NULL AND m2.status = 'active') AS member_count
       FROM organizations o
       JOIN organization_members om ON om.organization_id = o.id
       WHERE om.user_id = $1 AND om.deleted_at IS NULL AND om.status = 'active'
       ORDER BY om.joined_at ASC`,
      [req.auth!.userId]
    );
    res.status(200).json({ success: true, data: rows.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = String(req.params.id);
    const member = req.auth!.memberships.find((m) => m.organizationId === orgId);
    if (!member) {
      throw new AppError(403, 'ORG_ACCESS_DENIED', 'You do not have access to this organization.');
    }

    const orgRes = await query(
      `SELECT id, name, slug, description, industry, settings, created_at, updated_at
       FROM organizations WHERE id = $1`,
      [orgId]
    );
    if (!orgRes.rows[0]) {
      throw new AppError(404, 'ORG_NOT_FOUND', 'Organization not found.');
    }

    const projectsRes = await query(
      `SELECT id, name, code, description, status, is_sample, created_at
       FROM projects WHERE organization_id = $1 AND deleted_at IS NULL
       ORDER BY created_at DESC`,
      [orgId]
    );

    res.status(200).json({
      success: true,
      data: {
        ...orgRes.rows[0],
        role: member.role,
        projects: projectsRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = String(req.params.id);
    const member = req.auth!.memberships.find((m) => m.organizationId === orgId);
    if (!member) {
      throw new AppError(403, 'ORG_ACCESS_DENIED', 'You do not have access to this organization.');
    }
    if (member.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only organization admins can update organization settings.');
    }

    const parsed = updateOrgSchema.parse(req.body);
    const updated = await query(
      `UPDATE organizations
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           industry = COALESCE($3, industry),
           settings = CASE WHEN $4::jsonb IS NOT NULL THEN settings || $4::jsonb ELSE settings END
       WHERE id = $5
       RETURNING id, name, slug, description, industry, settings, updated_at`,
      [
        parsed.name ?? null,
        parsed.description ?? null,
        parsed.industry ?? null,
        parsed.settings ? JSON.stringify(parsed.settings) : null,
        orgId,
      ]
    );

    await logActivity({
      organizationId: orgId,
      userId: req.auth!.userId,
      action: 'organization.update',
      entityType: 'organization',
      entityId: orgId,
      summary: `Updated organization settings`,
      ipAddress: req.ip || '',
    });

    res.status(200).json({ success: true, data: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = String(req.params.id);
    const member = req.auth!.memberships.find((m) => m.organizationId === orgId);
    if (!member) {
      throw new AppError(403, 'ORG_ACCESS_DENIED', 'You do not have access to this company.');
    }
    if (member.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only company admins can delete the company.');
    }

    await withTransaction(async (client) => {
      await client.query(`UPDATE sessions SET active_organization_id = NULL WHERE active_organization_id = $1`, [orgId]);
      const delRes = await client.query(`DELETE FROM organizations WHERE id = $1 RETURNING id`, [orgId]);
      if (delRes.rowCount === 0) {
        throw new AppError(404, 'ORG_NOT_FOUND', 'Company not found.');
      }
    });

    res.status(200).json({ success: true, data: { deleted: true, organizationId: orgId } });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/switch', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = String(req.params.id);
    const member = req.auth!.memberships.find((m) => m.organizationId === orgId);
    if (!member) {
      throw new AppError(403, 'ORG_ACCESS_DENIED', 'You are not an active member of this organization.');
    }

    await query(`UPDATE sessions SET active_organization_id = $1 WHERE id = $2`, [
      orgId,
      req.auth!.sessionId,
    ]);

    res.status(200).json({
      success: true,
      data: { activeOrganizationId: orgId, activeRole: member.role },
    });
  } catch (err) {
    next(err);
  }
});

// Organization Projects endpoints
router.get('/:id/projects', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = String(req.params.id);
    const member = req.auth!.memberships.find((m) => m.organizationId === orgId);
    if (!member) {
      throw new AppError(403, 'ORG_ACCESS_DENIED', 'Access denied to this organization.');
    }

    const projects = await query(
      `SELECT p.id, p.name, p.code, p.description, p.status, p.is_sample, p.created_at,
              (SELECT COUNT(*)::int FROM documents d WHERE d.project_id = p.id AND d.deleted_at IS NULL) AS document_count,
              (SELECT COUNT(*)::int FROM decisions dec WHERE dec.project_id = p.id AND dec.deleted_at IS NULL) AS decision_count
       FROM projects p
       WHERE p.organization_id = $1 AND p.deleted_at IS NULL
       ORDER BY p.created_at DESC`,
      [orgId]
    );
    res.status(200).json({ success: true, data: projects.rows });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/projects',
  requireRole('ADMIN', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.id);
      if (orgId !== req.auth!.activeOrganizationId) {
        const member = req.auth!.memberships.find((m) => m.organizationId === orgId);
        if (!member || !['ADMIN', 'MANAGER'].includes(member.role)) {
          throw new AppError(403, 'FORBIDDEN', 'Manager or Admin role required in this organization.');
        }
      }
      const parsed = createProjectSchema.parse(req.body);
      const created = await query(
        `INSERT INTO projects (organization_id, name, code, description, status, lead_user_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6)
         RETURNING id, organization_id, name, code, description, status, is_sample, created_at`,
        [orgId, parsed.name, parsed.code, parsed.description, parsed.status, req.auth!.userId]
      );

      await logActivity({
        organizationId: orgId,
        userId: req.auth!.userId,
        action: 'project.create',
        entityType: 'project',
        entityId: created.rows[0].id,
        summary: `Created project ${parsed.name} (${parsed.code})`,
        ipAddress: req.ip || '',
      });

      res.status(201).json({ success: true, data: created.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

