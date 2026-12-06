import nodemailer from 'nodemailer';
import { env, isSmtpConfigured } from '../config/env.js';

export interface EmailSendResult {
  delivered: boolean;
  providerConfigured: boolean;
  deliveryMode: 'smtp' | 'unconfigured';
  message: string;
  devNotice?: string;
}

function createTransporter() {
  return nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  });
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  otp: string;
  verificationUrl: string;
}): Promise<EmailSendResult> {
  if (!isSmtpConfigured()) {
    if (!env.isProd) {
      console.info(
        `[EmailProvider:Unconfigured] Verification required for ${params.to}. ` +
          `SMTP is not configured; use the verification link or OTP from local development setup.`
      );
    }
    return {
      delivered: false,
      providerConfigured: false,
      deliveryMode: 'unconfigured',
      message:
        'SMTP email provider is not configured on this server. Real email delivery was not attempted.',
      devNotice:
        'Development mode: configure SMTP_HOST, SMTP_USER, and SMTP_PASS in backend/.env to send real emails, or use the dev verification banner instructions.',
    };
  }

  const transporter = createTransporter();
  await transporter.sendMail({
    from: env.smtpFrom,
    to: params.to,
    subject: 'Verify your PROJECT ECHO account',
    text: `Hello ${params.fullName},\n\nYour PROJECT ECHO verification code is: ${params.otp}\nOr open: ${params.verificationUrl}\n\nThis code expires in 30 minutes and can be used once.`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#060911;color:#e2e8f0;padding:24px;border-radius:12px;">
        <h2 style="color:#22d3ee;margin:0 0 12px;">PROJECT ECHO · Verify Email</h2>
        <p>Hello ${params.fullName},</p>
        <p>Use the single-use verification code below (valid for 30 minutes):</p>
        <div style="font-size:28px;font-weight:700;letter-spacing:6px;color:#22d3ee;margin:16px 0;">${params.otp}</div>
        <p>Or verify directly: <a href="${params.verificationUrl}" style="color:#38bdf8;">Verify Account</a></p>
      </div>
    `,
  });

  return {
    delivered: true,
    providerConfigured: true,
    deliveryMode: 'smtp',
    message: 'Verification email sent via configured SMTP provider.',
  };
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
}): Promise<EmailSendResult> {
  if (!isSmtpConfigured()) {
    return {
      delivered: false,
      providerConfigured: false,
      deliveryMode: 'unconfigured',
      message:
        'SMTP email provider is not configured on this server. Password reset email was not sent.',
      devNotice:
        'Development mode: configure SMTP_HOST, SMTP_USER, and SMTP_PASS in backend/.env to enable password reset emails.',
    };
  }

  const transporter = createTransporter();
  await transporter.sendMail({
    from: env.smtpFrom,
    to: params.to,
    subject: 'Reset your PROJECT ECHO password',
    text: `Hello ${params.fullName},\n\nReset your password using this single-use link (valid 30 minutes):\n${params.resetUrl}`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#060911;color:#e2e8f0;padding:24px;border-radius:12px;">
        <h2 style="color:#22d3ee;margin:0 0 12px;">PROJECT ECHO · Password Reset</h2>
        <p>Hello ${params.fullName},</p>
        <p>Click below to set a new password (single-use, expires in 30 minutes):</p>
        <p><a href="${params.resetUrl}" style="color:#38bdf8;">Reset Password</a></p>
      </div>
    `,
  });

  return {
    delivered: true,
    providerConfigured: true,
    deliveryMode: 'smtp',
    message: 'Password reset email sent via configured SMTP provider.',
  };
}

export async function sendInvitationEmail(params: {
  to: string;
  organizationName: string;
  role: string;
  inviteUrl: string;
}): Promise<EmailSendResult> {
  if (!isSmtpConfigured()) {
    return {
      delivered: false,
      providerConfigured: false,
      deliveryMode: 'unconfigured',
      message:
        'SMTP email provider is not configured. Share the generated invitation link securely with the team member.',
    };
  }

  const transporter = createTransporter();
  await transporter.sendMail({
    from: env.smtpFrom,
    to: params.to,
    subject: `Invitation to join ${params.organizationName} on PROJECT ECHO`,
    text: `You have been invited to join ${params.organizationName} as ${params.role}.\nAccept invitation: ${params.inviteUrl}`,
  });

  return {
    delivered: true,
    providerConfigured: true,
    deliveryMode: 'smtp',
    message: 'Invitation email sent.',
  };
}

