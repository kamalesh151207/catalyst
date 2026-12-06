import { Request, Response, NextFunction } from 'express';
import { query } from '../database/pool.js';
import { hashToken, timingSafeEqualHex } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export type OrgRole = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

export interface AuthMembership {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: OrgRole;
  status: string;
}

export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  contactNumber: string;
  accountType: 'user' | 'company';
  preferredLanguage: string;
  hasSeenWelcomePopup: boolean;
  activeOrganizationId: string | null;
  activeRole: OrgRole | null;
  memberships: AuthMembership[];
  csrfTokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export const SESSION_COOKIE_NAME = 'echo_session';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }

    const tokenHash = hashToken(rawToken);
    const sessionRes = await query<{
      session_id: string;
      user_id: string;
      active_organization_id: string | null;
      csrf_token_hash: string;
      expires_at: Date;
      email: string;
      full_name: string;
      email_verified: boolean;
      is_active: boolean;
      preferred_language: string;
      has_seen_welcome_popup: boolean;
      contact_number: string;
      account_type: 'user' | 'company';
    }>(
      `SELECT s.id AS session_id, s.user_id, s.active_organization_id, s.csrf_token_hash, s.expires_at,
              u.email, u.full_name, u.email_verified, u.is_active, u.preferred_language,
              u.has_seen_welcome_popup, u.contact_number, u.account_type
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()`,
      [tokenHash]
    );

    const row = sessionRes.rows[0];
    if (!row) {
      throw new AppError(401, 'SESSION_EXPIRED', 'Session is invalid or has expired.');
    }

    if (!row.is_active) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been disabled.');
    }

    if (!row.email_verified) {
      throw new AppError(403, 'EMAIL_UNVERIFIED', 'Please verify your email address first.');
    }

    // CSRF validation on state-changing requests
    if (!SAFE_METHODS.has(req.method.toUpperCase())) {
      const headerCsrf = req.header('x-csrf-token') || '';
      if (!headerCsrf) {
        throw new AppError(403, 'CSRF_MISSING', 'Missing CSRF protection token.');
      }
      const headerHash = hashToken(headerCsrf);
      if (!timingSafeEqualHex(headerHash, row.csrf_token_hash)) {
        throw new AppError(403, 'CSRF_INVALID', 'Invalid CSRF protection token.');
      }
    }

    const membershipsRes = await query<{
      organization_id: string;
      organization_name: string;
      organization_slug: string;
      role: OrgRole;
      status: string;
    }>(
      `SELECT om.organization_id, o.name AS organization_name, o.slug AS organization_slug,
              om.role, om.status
       FROM organization_members om
       JOIN organizations o ON o.id = om.organization_id
       WHERE om.user_id = $1 AND om.deleted_at IS NULL AND om.status = 'active'
       ORDER BY om.joined_at ASC`,
      [row.user_id]
    );

    const memberships: AuthMembership[] = membershipsRes.rows.map((m) => ({
      organizationId: m.organization_id,
      organizationName: m.organization_name,
      organizationSlug: m.organization_slug,
      role: m.role,
      status: m.status,
    }));

    // Resolve requested organization ONLY against verified active memberships
    const requestedOrgId = req.header('x-organization-id')?.trim();
    let activeMembership: AuthMembership | undefined;

    if (requestedOrgId) {
      activeMembership = memberships.find((m) => m.organizationId === requestedOrgId);
      if (!activeMembership) {
        throw new AppError(
          403,
          'ORG_ACCESS_DENIED',
          'You do not have access to the requested organization.'
        );
      }
    } else if (row.active_organization_id) {
      activeMembership = memberships.find((m) => m.organizationId === row.active_organization_id);
    }

    if (!activeMembership && memberships.length > 0) {
      activeMembership = memberships[0];
    }

    req.auth = {
      sessionId: row.session_id,
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      contactNumber: row.contact_number || '',
      accountType: row.account_type || 'company',
      preferredLanguage: row.preferred_language,
      hasSeenWelcomePopup: Boolean(row.has_seen_welcome_popup),
      activeOrganizationId: activeMembership?.organizationId ?? null,
      activeRole: activeMembership?.role ?? null,
      memberships,
      csrfTokenHash: row.csrf_token_hash,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireOrganization(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
  }
  if (!req.auth.activeOrganizationId || !req.auth.activeRole) {
    return next(
      new AppError(403, 'NO_ORGANIZATION', 'No active organization membership found.')
    );
  }
  next();
}

export function requireRole(...allowedRoles: OrgRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth?.activeOrganizationId || !req.auth.activeRole) {
      return next(new AppError(403, 'NO_ORGANIZATION', 'Organization membership required.'));
    }
    if (!allowedRoles.includes(req.auth.activeRole)) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          `This action requires one of the following roles: ${allowedRoles.join(', ')}.`
        )
      );
    }
    next();
  };
}

