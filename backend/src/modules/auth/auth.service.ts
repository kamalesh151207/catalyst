import { Response } from 'express';
import { env } from '../../config/env.js';
import { pool, query, withTransaction } from '../../database/pool.js';
import { SESSION_COOKIE_NAME } from '../../middleware/auth.middleware.js';
import { logActivity } from '../../services/audit.service.js';
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from '../../services/email.service.js';
import {
  generateNumericOtp,
  generateSecureToken,
  hashPassword,
  hashToken,
  slugify,
  verifyPassword,
} from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

export const CSRF_COOKIE_NAME = 'echo_csrf';

export function setSessionCookies(
  res: Response,
  rawSessionToken: string,
  rawCsrfToken: string,
  rememberMe: boolean
) {
  const maxAgeMs = rememberMe
    ? env.rememberMeTtlDays * 24 * 60 * 60 * 1000
    : env.sessionTtlHours * 60 * 60 * 1000;

  res.cookie(SESSION_COOKIE_NAME, rawSessionToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  });

  res.cookie(CSRF_COOKIE_NAME, rawCsrfToken, {
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearSessionCookies(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
}

async function createSessionForUser(params: {
  userId: string;
  activeOrganizationId: string | null;
  rememberMe: boolean;
  userAgent: string;
  ipAddress: string;
}) {
  const rawSessionToken = generateSecureToken(32);
  const rawCsrfToken = generateSecureToken(24);
  const ttlHours = params.rememberMe ? env.rememberMeTtlDays * 24 : env.sessionTtlHours;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  await query(
    `INSERT INTO sessions (user_id, active_organization_id, token_hash, csrf_token_hash, remember_me, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      params.userId,
      params.activeOrganizationId,
      hashToken(rawSessionToken),
      hashToken(rawCsrfToken),
      params.rememberMe,
      params.userAgent.slice(0, 500),
      params.ipAddress.slice(0, 64),
      expiresAt,
    ]
  );

  return { rawSessionToken, rawCsrfToken, expiresAt };
}

export async function registerUser(input: {
  accountType?: 'user' | 'company';
  fullName?: string;
  contactNumber?: string;
  email: string;
  companyName?: string;
  organizationName?: string;
  invitationToken?: string;
  password: string;
  ipAddress: string;
}) {
  const existing = await query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
    input.email,
  ]);
  if (existing.rows.length > 0) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const accountType = input.accountType || 'user';
  const resolvedOrgName = (input.organizationName || input.companyName || '').trim();
  const resolvedFullName =
    (input.fullName || '').trim() || resolvedOrgName || input.email.split('@')[0];
  const contactNumber = (input.contactNumber || '').trim();

  const passwordHash = await hashPassword(input.password);
  const rawVerifyToken = generateSecureToken(32);
  const rawOtp = generateNumericOtp(6);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  const result = await withTransaction(async (client) => {
    const userRes = await client.query<{ id: string; email: string; full_name: string }>(
      `INSERT INTO users (full_name, email, contact_number, account_type, password_hash, email_verified, is_active)
       VALUES ($1, $2, $3, $4, $5, FALSE, TRUE)
       RETURNING id, email, full_name`,
      [resolvedFullName, input.email, contactNumber, accountType, passwordHash]
    );
    const user = userRes.rows[0];

    await client.query(
      `INSERT INTO user_voice_preferences (user_id, store_raw_audio)
       VALUES ($1, FALSE)`,
      [user.id]
    );

    let organization: { id: string; name: string; slug: string };
    let assignedRole: 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

    if (input.invitationToken) {
      const inviteRes = await client.query<{
        id: string;
        organization_id: string;
        email: string;
        role: 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
        status: string;
        expires_at: Date;
        org_name: string;
        org_slug: string;
      }>(
        `SELECT i.id, i.organization_id, i.email, i.role, i.status, i.expires_at,
                o.name AS org_name, o.slug AS org_slug
         FROM invitations i
         JOIN organizations o ON o.id = i.organization_id
         WHERE i.token_hash = $1`,
        [hashToken(input.invitationToken)]
      );
      const invite = inviteRes.rows[0];
      if (!invite || invite.status !== 'pending' || new Date(invite.expires_at) < new Date()) {
        throw new AppError(400, 'INVALID_INVITATION', 'Invitation is invalid or has expired.');
      }
      if (invite.email.toLowerCase() !== input.email.toLowerCase()) {
        throw new AppError(
          403,
          'INVITATION_EMAIL_MISMATCH',
          'This invitation was issued for a different email address.'
        );
      }

      assignedRole = invite.role;
      organization = {
        id: invite.organization_id,
        name: invite.org_name,
        slug: invite.org_slug,
      };

      await client.query(
        `INSERT INTO organization_members (organization_id, user_id, role, status)
         VALUES ($1, $2, $3, 'active')`,
        [organization.id, user.id, assignedRole]
      );
      await client.query(
        `UPDATE invitations SET status = 'accepted', accepted_at = NOW() WHERE id = $1`,
        [invite.id]
      );
    } else {
      const orgName = resolvedOrgName || `${resolvedFullName}'s Workspace`;
      const baseSlug = slugify(orgName);
      const uniqueSlug = `${baseSlug}-${generateSecureToken(3)}`;

      const orgRes = await client.query<{ id: string; name: string; slug: string }>(
        `INSERT INTO organizations (name, slug, created_by)
         VALUES ($1, $2, $3)
         RETURNING id, name, slug`,
        [orgName, uniqueSlug, user.id]
      );
      organization = orgRes.rows[0];
      assignedRole = 'ADMIN';

      await client.query(
        `INSERT INTO organization_members (organization_id, user_id, role, status)
         VALUES ($1, $2, 'ADMIN', 'active')`,
        [organization.id, user.id]
      );
    }

    await client.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, otp_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [user.id, hashToken(rawVerifyToken), hashToken(rawOtp), expiresAt]
    );

    return { user, organization, assignedRole };
  });

  await logActivity({
    organizationId: result.organization.id,
    userId: result.user.id,
    action: 'auth.register',
    entityType: 'user',
    entityId: result.user.id,
    summary: `${result.user.full_name} registered with role ${result.assignedRole}`,
    ipAddress: input.ipAddress,
  });

  const verificationUrl = `${env.appOrigin}/verify-email?token=${rawVerifyToken}`;
  const emailDelivery = await sendVerificationEmail({
    to: result.user.email,
    fullName: result.user.full_name,
    otp: rawOtp,
    verificationUrl,
  });

  return {
    user: {
      id: result.user.id,
      fullName: result.user.full_name,
      email: result.user.email,
      emailVerified: false,
    },
    organization: result.organization,
    assignedRole: result.assignedRole,
    emailDelivery,
    // Expose dev verification OTP ONLY when SMTP is not configured AND running in non-production
    ...( !emailDelivery.providerConfigured && !env.isProd
      ? {
          devVerification: {
            otp: rawOtp,
            verificationToken: rawVerifyToken,
            note: 'Displayed only because NODE_ENV !== production and SMTP is unconfigured.',
          },
        }
      : {}),
  };
}

export async function verifyEmailAccount(input: {
  token?: string;
  email?: string;
  otp?: string;
  userAgent: string;
  ipAddress: string;
}) {
  const verifiedUser = await withTransaction(async (client) => {
    let row:
      | {
          token_id: string;
          user_id: string;
          full_name: string;
          email: string;
          is_active: boolean;
        }
      | undefined;

    if (input.token) {
      const res = await client.query<{
        token_id: string;
        user_id: string;
        full_name: string;
        email: string;
        is_active: boolean;
      }>(
        `SELECT evt.id AS token_id, u.id AS user_id, u.full_name, u.email, u.is_active
         FROM email_verification_tokens evt
         JOIN users u ON u.id = evt.user_id
         WHERE evt.token_hash = $1 AND evt.used_at IS NULL AND evt.expires_at > NOW()`,
        [hashToken(input.token)]
      );
      row = res.rows[0];
    } else if (input.email && input.otp) {
      const res = await client.query<{
        token_id: string;
        user_id: string;
        full_name: string;
        email: string;
        is_active: boolean;
      }>(
        `SELECT evt.id AS token_id, u.id AS user_id, u.full_name, u.email, u.is_active
         FROM email_verification_tokens evt
         JOIN users u ON u.id = evt.user_id
         WHERE u.email = $1 AND evt.otp_hash = $2 AND evt.used_at IS NULL AND evt.expires_at > NOW()
         ORDER BY evt.created_at DESC
         LIMIT 1`,
        [input.email, hashToken(input.otp)]
      );
      row = res.rows[0];
    }

    if (!row) {
      throw new AppError(
        400,
        'INVALID_VERIFICATION_TOKEN',
        'Verification code or link is invalid, expired, or already used.'
      );
    }

    if (!row.is_active) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been disabled.');
    }

    await client.query(`UPDATE email_verification_tokens SET used_at = NOW() WHERE id = $1`, [
      row.token_id,
    ]);
    await client.query(
      `UPDATE users SET email_verified = TRUE, last_login_at = NOW() WHERE id = $1`,
      [row.user_id]
    );

    const orgRes = await client.query<{ organization_id: string }>(
      `SELECT organization_id FROM organization_members
       WHERE user_id = $1 AND deleted_at IS NULL AND status = 'active'
       ORDER BY joined_at ASC LIMIT 1`,
      [row.user_id]
    );

    return {
      userId: row.user_id,
      fullName: row.full_name,
      email: row.email,
      activeOrganizationId: orgRes.rows[0]?.organization_id ?? null,
    };
  });

  const session = await createSessionForUser({
    userId: verifiedUser.userId,
    activeOrganizationId: verifiedUser.activeOrganizationId,
    rememberMe: false,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress,
  });

  return {
    user: {
      id: verifiedUser.userId,
      fullName: verifiedUser.fullName,
      email: verifiedUser.email,
      emailVerified: true,
    },
    activeOrganizationId: verifiedUser.activeOrganizationId,
    session,
  };
}

export async function resendVerification(email: string) {
  const userRes = await query<{
    id: string;
    full_name: string;
    email: string;
    email_verified: boolean;
  }>('SELECT id, full_name, email, email_verified FROM users WHERE email = $1', [email]);

  const user = userRes.rows[0];
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'No account found with this email address.');
  }
  if (user.email_verified) {
    throw new AppError(400, 'ALREADY_VERIFIED', 'This email address is already verified.');
  }

  const rawVerifyToken = generateSecureToken(32);
  const rawOtp = generateNumericOtp(6);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE email_verification_tokens SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [user.id]
    );
    await client.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, otp_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [user.id, hashToken(rawVerifyToken), hashToken(rawOtp), expiresAt]
    );
  });

  const emailDelivery = await sendVerificationEmail({
    to: user.email,
    fullName: user.full_name,
    otp: rawOtp,
    verificationUrl: `${env.appOrigin}/verify-email?token=${rawVerifyToken}`,
  });

  return {
    emailDelivery,
    ...( !emailDelivery.providerConfigured && !env.isProd
      ? { devVerification: { otp: rawOtp, verificationToken: rawVerifyToken } }
      : {}),
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
  rememberMe: boolean;
  userAgent: string;
  ipAddress: string;
}) {
  const userRes = await query<{
    id: string;
    full_name: string;
    email: string;
    password_hash: string;
    email_verified: boolean;
    is_active: boolean;
    failed_login_attempts: number;
    locked_until: Date | null;
    preferred_language: string;
    has_seen_welcome_popup: boolean;
  }>(
    `SELECT id, full_name, email, password_hash, email_verified, is_active,
            failed_login_attempts, locked_until, preferred_language, has_seen_welcome_popup
     FROM users WHERE email = $1`,
    [input.email]
  );

  const user = userRes.rows[0];
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email address or password.');
  }

  if (!user.is_active) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been disabled by an administrator.');
  }

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    const minutesLeft = Math.ceil(
      (new Date(user.locked_until).getTime() - Date.now()) / 60000
    );
    throw new AppError(
      429,
      'ACCOUNT_LOCKED',
      `Too many failed login attempts. Try again in ${minutesLeft} minute(s).`
    );
  }

  const valid = await verifyPassword(user.password_hash, input.password);
  if (!valid) {
    const attempts = user.failed_login_attempts + 1;
    let lockUntil: Date | null = null;
    if (attempts >= 10) {
      lockUntil = new Date(Date.now() + 30 * 60 * 1000);
    } else if (attempts >= 7) {
      lockUntil = new Date(Date.now() + 15 * 60 * 1000);
    } else if (attempts >= 5) {
      lockUntil = new Date(Date.now() + 5 * 60 * 1000);
    }

    await query(
      `UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3`,
      [attempts, lockUntil, user.id]
    );
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email address or password.');
  }

  if (!user.email_verified) {
    throw new AppError(
      403,
      'EMAIL_UNVERIFIED',
      'Your email address has not been verified yet. Please complete email verification.'
    );
  }

  await query(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $1`,
    [user.id]
  );

  const membershipsRes = await query<{
    organization_id: string;
    organization_name: string;
    organization_slug: string;
    role: 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
  }>(
    `SELECT om.organization_id, o.name AS organization_name, o.slug AS organization_slug, om.role
     FROM organization_members om
     JOIN organizations o ON o.id = om.organization_id
     WHERE om.user_id = $1 AND om.deleted_at IS NULL AND om.status = 'active'
     ORDER BY om.joined_at ASC`,
    [user.id]
  );

  const activeOrgId = membershipsRes.rows[0]?.organization_id ?? null;

  // Session identifier rotation: always mint a fresh session ID and token
  const session = await createSessionForUser({
    userId: user.id,
    activeOrganizationId: activeOrgId,
    rememberMe: input.rememberMe,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress,
  });

  if (activeOrgId) {
    await logActivity({
      organizationId: activeOrgId,
      userId: user.id,
      action: 'auth.login',
      entityType: 'session',
      summary: `${user.full_name} signed in`,
      ipAddress: input.ipAddress,
    });
  }

  return {
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      preferredLanguage: user.preferred_language,
      hasSeenWelcomePopup: Boolean(user.has_seen_welcome_popup),
    },
    memberships: membershipsRes.rows.map((m) => ({
      organizationId: m.organization_id,
      organizationName: m.organization_name,
      organizationSlug: m.organization_slug,
      role: m.role,
    })),
    activeOrganizationId: activeOrgId,
    session,
  };
}

export async function requestPasswordReset(email: string) {
  const userRes = await query<{ id: string; full_name: string; email: string; is_active: boolean }>(
    'SELECT id, full_name, email, is_active FROM users WHERE email = $1',
    [email]
  );
  const user = userRes.rows[0];

  if (!user || !user.is_active) {
    // Do not enumerate accounts
    return {
      message: 'If an active account exists for this email, reset instructions have been processed.',
      emailDelivery: {
        delivered: false,
        providerConfigured: Boolean(env.smtpHost && env.smtpUser && env.smtpPass),
        deliveryMode: env.smtpHost ? 'smtp' : 'unconfigured',
        message: 'Processed request.',
      },
    };
  }

  const rawToken = generateSecureToken(32);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
      [user.id]
    );
    await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, hashToken(rawToken), expiresAt]
    );
  });

  const resetUrl = `${env.appOrigin}/reset-password?token=${rawToken}`;
  const emailDelivery = await sendPasswordResetEmail({
    to: user.email,
    fullName: user.full_name,
    resetUrl,
  });

  return {
    message: emailDelivery.delivered
      ? 'Password reset instructions were sent to your email.'
      : emailDelivery.message,
    emailDelivery,
    ...( !emailDelivery.providerConfigured && !env.isProd
      ? { devReset: { resetToken: rawToken, resetUrl } }
      : {}),
  };
}

export async function resetPasswordWithToken(input: { token: string; newPassword: string }) {
  const tokenHash = hashToken(input.token);
  const newHash = await hashPassword(input.newPassword);

  const userId = await withTransaction(async (client) => {
    const res = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()`,
      [tokenHash]
    );
    const row = res.rows[0];
    if (!row) {
      throw new AppError(
        400,
        'INVALID_RESET_TOKEN',
        'Password reset link is invalid, expired, or has already been used.'
      );
    }

    await client.query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`, [row.id]);
    await client.query(
      `UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL WHERE id = $2`,
      [newHash, row.user_id]
    );
    // Revoke all existing sessions for security
    await client.query(`UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
      row.user_id,
    ]);

    return row.user_id;
  });

  return { userId, reset: true };
}

export async function revokeSessionById(sessionId: string) {
  await query(`UPDATE sessions SET revoked_at = NOW() WHERE id = $1`, [sessionId]);
}

export async function listUserSessions(userId: string) {
  const res = await query<{
    id: string;
    user_agent: string;
    ip_address: string;
    remember_me: boolean;
    expires_at: Date;
    created_at: Date;
  }>(
    `SELECT id, user_agent, ip_address, remember_me, expires_at, created_at
     FROM sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY created_at DESC`,
    [userId]
  );
  return res.rows;
}

export async function revokeSpecificUserSession(userId: string, targetSessionId: string) {
  const res = await query(
    `UPDATE sessions SET revoked_at = NOW()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
     RETURNING id`,
    [targetSessionId, userId]
  );
  if (res.rowCount === 0) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Session not found.');
  }
}

export async function deleteUserAccount(userId: string) {
  await withTransaction(async (client) => {
    await client.query(`UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1`, [userId]);
    const res = await client.query(`DELETE FROM users WHERE id = $1 RETURNING id`, [userId]);
    if (res.rowCount === 0) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User account not found.');
    }
  });
}

export async function ensurePoolHealth(): Promise<boolean> {
  const res = await pool.query('SELECT 1');
  return res.rowCount === 1;
}

