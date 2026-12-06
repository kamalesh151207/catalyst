import { Request, Response, NextFunction } from 'express';
import { query } from '../../database/pool.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '../../validators/auth.validators.js';
import {
  clearSessionCookies,
  deleteUserAccount,
  listUserSessions,
  loginUser,
  registerUser,
  requestPasswordReset,
  resendVerification,
  resetPasswordWithToken,
  revokeSessionById,
  revokeSpecificUserSession,
  setSessionCookies,
  verifyEmailAccount,
} from './auth.service.js';

export async function registerController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = registerSchema.parse(req.body);
    const data = await registerUser({
      accountType: parsed.accountType,
      fullName: parsed.fullName,
      contactNumber: parsed.contactNumber,
      email: parsed.email,
      companyName: parsed.companyName,
      organizationName: parsed.organizationName,
      invitationToken: parsed.invitationToken,
      password: parsed.password,
      ipAddress: req.ip || '',
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function verifyEmailController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = verifyEmailSchema.parse(req.body);
    const result = await verifyEmailAccount({
      token: parsed.token,
      email: parsed.email,
      otp: parsed.otp,
      userAgent: req.get('user-agent') || '',
      ipAddress: req.ip || '',
    });
    setSessionCookies(
      res,
      result.session.rawSessionToken,
      result.session.rawCsrfToken,
      false
    );
    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        activeOrganizationId: result.activeOrganizationId,
        csrfToken: result.session.rawCsrfToken,
        redirectTo: '/onboarding',
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function resendVerificationController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const parsed = resendVerificationSchema.parse(req.body);
    const data = await resendVerification(parsed.email);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function loginController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = loginSchema.parse(req.body);
    const result = await loginUser({
      email: parsed.email,
      password: parsed.password,
      rememberMe: parsed.rememberMe,
      userAgent: req.get('user-agent') || '',
      ipAddress: req.ip || '',
    });

    setSessionCookies(
      res,
      result.session.rawSessionToken,
      result.session.rawCsrfToken,
      parsed.rememberMe
    );

    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        memberships: result.memberships,
        activeOrganizationId: result.activeOrganizationId,
        csrfToken: result.session.rawCsrfToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logoutController(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.auth?.sessionId) {
      await revokeSessionById(req.auth.sessionId);
    }
    clearSessionCookies(res);
    res.status(200).json({ success: true, data: { loggedOut: true } });
  } catch (err) {
    next(err);
  }
}

export async function meController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = req.auth!;
    const prefsRes = await query(
      `SELECT wake_word_enabled, mic_permission_granted, preferred_language, auto_detect_language,
              voice_response_enabled, voice_name, voice_gender, speech_rate, speech_volume,
              wake_word_sensitivity, save_conversation_history, store_raw_audio
       FROM user_voice_preferences WHERE user_id = $1`,
      [auth.userId]
    );
    res.status(200).json({
      success: true,
      data: {
        user: {
          id: auth.userId,
          email: auth.email,
          fullName: auth.fullName,
          contactNumber: auth.contactNumber,
          accountType: auth.accountType,
          preferredLanguage: auth.preferredLanguage,
          hasSeenWelcomePopup: auth.hasSeenWelcomePopup,
        },
        activeOrganizationId: auth.activeOrganizationId,
        activeRole: auth.activeRole,
        memberships: auth.memberships,
        voicePreferences: prefsRes.rows[0] ?? null,
        sessionId: auth.sessionId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProfileController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const auth = req.auth!;
    const updated = await query<{
      id: string;
      full_name: string;
      email: string;
      contact_number: string;
      preferred_language: string;
    }>(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           contact_number = COALESCE($2, contact_number),
           preferred_language = COALESCE($3, preferred_language)
       WHERE id = $4
       RETURNING id, full_name, email, contact_number, preferred_language`,
      [parsed.fullName ?? null, parsed.contactNumber ?? null, parsed.preferredLanguage ?? null, auth.userId]
    );
    res.status(200).json({ success: true, data: updated.rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function markWelcomeSeenController(req: Request, res: Response, next: NextFunction) {
  try {
    await query(`UPDATE users SET has_seen_welcome_popup = TRUE WHERE id = $1`, [
      req.auth!.userId,
    ]);
    res.status(200).json({ success: true, data: { hasSeenWelcomePopup: true } });
  } catch (err) {
    next(err);
  }
}

export async function forgotPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = forgotPasswordSchema.parse(req.body);
    const data = await requestPasswordReset(parsed.email);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function resetPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = resetPasswordSchema.parse(req.body);
    const data = await resetPasswordWithToken({
      token: parsed.token,
      newPassword: parsed.password,
    });
    clearSessionCookies(res);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function listSessionsController(req: Request, res: Response, next: NextFunction) {
  try {
    const sessions = await listUserSessions(req.auth!.userId);
    res.status(200).json({
      success: true,
      data: { currentSessionId: req.auth!.sessionId, sessions },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeSessionController(req: Request, res: Response, next: NextFunction) {
  try {
    await revokeSpecificUserSession(req.auth!.userId, String(req.params.id));
    res.status(200).json({ success: true, data: { revoked: true } });
  } catch (err) {
    next(err);
  }
}

export async function deleteAccountController(req: Request, res: Response, next: NextFunction) {
  try {
    await deleteUserAccount(req.auth!.userId);
    clearSessionCookies(res);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
}

