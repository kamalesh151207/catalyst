import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../database/pool.js';
import { requireAuth, requireOrganization, requireRole } from '../../middleware/auth.middleware.js';
import { createNotification, logActivity } from '../../services/audit.service.js';
import { sendInvitationEmail } from '../../services/email.service.js';
import { generateSecureToken, hashToken } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

const router = Router();
router.use(requireAuth);

const inviteSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE']).default('EMPLOYEE'),
  jobTitle: z.string().trim().max(120).optional().default(''),
  department: z.string().trim().max(120).optional().default(''),
});

const acceptInviteSchema = z.object({
  token: z.string().trim().min(10),
});

const updateRoleSchema = z.object({
  role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE']),
  jobTitle: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
});

router.get('/', requireOrganization, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const membersRes = await query(
      `SELECT om.id, om.user_id, u.full_name, u.email, om.role, om.job_title, om.department,
              om.status, om.joined_at, u.last_login_at
       FROM organization_members om
       JOIN users u ON u.id = om.user_id
       WHERE om.organization_id = $1 AND om.deleted_at IS NULL
       ORDER BY om.joined_at ASC`,
      [orgId]
    );

    let invitations: unknown[] = [];
    if (req.auth!.activeRole === 'ADMIN' || req.auth!.activeRole === 'MANAGER') {
      const invRes = await query(
        `SELECT id, email, role, status, expires_at, created_at
         FROM invitations
         WHERE organization_id = $1 AND status = 'pending' AND expires_at > NOW()
         ORDER BY created_at DESC`,
        [orgId]
      );
      invitations = invRes.rows;
    }

    res.status(200).json({
      success: true,
      data: {
        members: membersRes.rows,
        invitations,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/invite',
  requireOrganization,
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.activeOrganizationId!;
      const parsed = inviteSchema.parse(req.body);

      const existingMember = await query(
        `SELECT om.id FROM organization_members om
         JOIN users u ON u.id = om.user_id
         WHERE om.organization_id = $1 AND u.email = $2 AND om.deleted_at IS NULL`,
        [orgId, parsed.email]
      );
      if (existingMember.rows.length > 0) {
        throw new AppError(409, 'ALREADY_MEMBER', 'This user is already a member of the organization.');
      }

      const rawToken = generateSecureToken(24);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const orgRes = await query<{ name: string }>('SELECT name FROM organizations WHERE id = $1', [
        orgId,
      ]);
      const orgName = orgRes.rows[0]?.name || 'Organization';

      const invRes = await query(
        `INSERT INTO invitations (organization_id, email, role, token_hash, invited_by, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, email, role, status, expires_at, created_at`,
        [orgId, parsed.email, parsed.role, hashToken(rawToken), req.auth!.userId, expiresAt]
      );

      const inviteUrl = `${env.appOrigin}/register?invite=${rawToken}`;
      const emailDelivery = await sendInvitationEmail({
        to: parsed.email,
        organizationName: orgName,
        role: parsed.role,
        inviteUrl,
      });

      await logActivity({
        organizationId: orgId,
        userId: req.auth!.userId,
        action: 'member.invite',
        entityType: 'invitation',
        entityId: invRes.rows[0].id,
        summary: `Invited ${parsed.email} as ${parsed.role}`,
        ipAddress: req.ip || '',
      });

      res.status(201).json({
        success: true,
        data: {
          invitation: invRes.rows[0],
          emailDelivery,
          inviteLink: inviteUrl,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/accept-invitation', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = acceptInviteSchema.parse(req.body);
    const auth = req.auth!;

    const membership = await withTransaction(async (client) => {
      const invRes = await client.query<{
        id: string;
        organization_id: string;
        email: string;
        role: 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
        status: string;
        expires_at: Date;
        org_name: string;
      }>(
        `SELECT i.id, i.organization_id, i.email, i.role, i.status, i.expires_at, o.name AS org_name
         FROM invitations i
         JOIN organizations o ON o.id = i.organization_id
         WHERE i.token_hash = $1`,
        [hashToken(parsed.token)]
      );
      const invite = invRes.rows[0];
      if (!invite || invite.status !== 'pending' || new Date(invite.expires_at) < new Date()) {
        throw new AppError(400, 'INVALID_INVITATION', 'Invitation is invalid or has expired.');
      }
      if (invite.email.toLowerCase() !== auth.email.toLowerCase()) {
        throw new AppError(
          403,
          'INVITATION_EMAIL_MISMATCH',
          'This invitation belongs to a different email address.'
        );
      }

      const inserted = await client.query(
        `INSERT INTO organization_members (organization_id, user_id, role, status)
         VALUES ($1, $2, $3, 'active')
         ON CONFLICT (organization_id, user_id)
         DO UPDATE SET deleted_at = NULL, status = 'active', role = EXCLUDED.role
         RETURNING id, organization_id, role, status`,
        [invite.organization_id, auth.userId, invite.role]
      );

      await client.query(
        `UPDATE invitations SET status = 'accepted', accepted_at = NOW() WHERE id = $1`,
        [invite.id]
      );
      await client.query(`UPDATE sessions SET active_organization_id = $1 WHERE id = $2`, [
        invite.organization_id,
        auth.sessionId,
      ]);

      return { ...inserted.rows[0], organizationName: invite.org_name };
    });

    await createNotification({
      organizationId: membership.organization_id,
      userId: auth.userId,
      type: 'organization',
      title: `Joined ${membership.organizationName}`,
      message: `You joined ${membership.organizationName} with role ${membership.role}.`,
      link: '/team',
    });

    res.status(200).json({ success: true, data: membership });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/role',
  requireOrganization,
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.activeOrganizationId!;
      const memberId = String(req.params.id);
      const parsed = updateRoleSchema.parse(req.body);

      const targetRes = await query<{ id: string; user_id: string; role: string }>(
        `SELECT id, user_id, role FROM organization_members
         WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
        [memberId, orgId]
      );
      const target = targetRes.rows[0];
      if (!target) {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Organization member not found.');
      }

      if (target.role === 'ADMIN' && parsed.role !== 'ADMIN') {
        const adminCountRes = await query<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM organization_members
           WHERE organization_id = $1 AND role = 'ADMIN' AND deleted_at IS NULL AND status = 'active'`,
          [orgId]
        );
        if ((adminCountRes.rows[0]?.count ?? 0) <= 1) {
          throw new AppError(
            400,
            'LAST_ADMIN',
            'Cannot demote the only remaining Organization Admin.'
          );
        }
      }

      const updated = await query(
        `UPDATE organization_members
         SET role = $1,
             job_title = COALESCE($2, job_title),
             department = COALESCE($3, department)
         WHERE id = $4 AND organization_id = $5
         RETURNING id, user_id, role, job_title, department, status`,
        [parsed.role, parsed.jobTitle ?? null, parsed.department ?? null, memberId, orgId]
      );

      await logActivity({
        organizationId: orgId,
        userId: req.auth!.userId,
        action: 'member.role_update',
        entityType: 'organization_member',
        entityId: memberId,
        summary: `Updated member role to ${parsed.role}`,
        ipAddress: req.ip || '',
      });

      res.status(200).json({ success: true, data: updated.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requireOrganization,
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.activeOrganizationId!;
      const memberId = String(req.params.id);

      const targetRes = await query<{ id: string; user_id: string; role: string }>(
        `SELECT id, user_id, role FROM organization_members
         WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
        [memberId, orgId]
      );
      const target = targetRes.rows[0];
      if (!target) {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Organization member not found.');
      }

      if (target.role === 'ADMIN') {
        const adminCountRes = await query<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM organization_members
           WHERE organization_id = $1 AND role = 'ADMIN' AND deleted_at IS NULL AND status = 'active'`,
          [orgId]
        );
        if ((adminCountRes.rows[0]?.count ?? 0) <= 1) {
          throw new AppError(400, 'LAST_ADMIN', 'Cannot remove the only remaining Admin.');
        }
      }

      await query(
        `UPDATE organization_members SET deleted_at = NOW(), status = 'disabled'
         WHERE id = $1 AND organization_id = $2`,
        [memberId, orgId]
      );

      await logActivity({
        organizationId: orgId,
        userId: req.auth!.userId,
        action: 'member.remove',
        entityType: 'organization_member',
        entityId: memberId,
        summary: `Removed member from organization`,
        ipAddress: req.ip || '',
      });

      res.status(200).json({ success: true, data: { removed: true } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

