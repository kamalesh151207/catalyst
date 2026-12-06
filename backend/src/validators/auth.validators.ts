import { z } from 'zod';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password is too long.')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character.');

export const registerSchema = z
  .object({
    accountType: z.enum(['user', 'company']).optional().default('user'),
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(150).optional(),
    contactNumber: z.string().trim().max(40).optional().default(''),
    email: z.string().trim().email('Please enter a valid email address.').toLowerCase(),
    companyName: z.string().trim().min(2).max(180).optional(),
    organizationName: z.string().trim().min(2).max(180).optional(),
    invitationToken: z.string().trim().min(10).optional(),
    password: passwordSchema,
    confirmPassword: z.string(),
    termsAccepted: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the terms and privacy policy.' }),
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  })
  .refine(
    (data) => {
      if (data.accountType === 'company') {
        return Boolean(data.organizationName || data.companyName || data.invitationToken);
      }
      return Boolean(data.fullName && data.fullName.trim().length >= 2);
    },
    {
      message: 'Please provide the required name or company name.',
      path: ['fullName'],
    }
  );

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').toLowerCase(),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional().default(false),
});

export const verifyEmailSchema = z
  .object({
    token: z.string().trim().optional(),
    email: z.string().trim().email().toLowerCase().optional(),
    otp: z.string().trim().length(6).optional(),
  })
  .refine((d) => Boolean(d.token || (d.email && d.otp)), {
    message: 'Provide either a verification token or both email and 6-digit OTP.',
  });

export const resendVerificationSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(10, 'Reset token is required.'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  contactNumber: z.string().trim().max(40).optional(),
  preferredLanguage: z.string().trim().min(2).max(20).optional(),
});

