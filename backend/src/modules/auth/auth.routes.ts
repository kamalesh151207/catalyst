import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { authRateLimiter } from '../../middleware/rateLimit.middleware.js';
import {
  deleteAccountController,
  forgotPasswordController,
  listSessionsController,
  loginController,
  logoutController,
  markWelcomeSeenController,
  meController,
  registerController,
  resendVerificationController,
  resetPasswordController,
  revokeSessionController,
  updateProfileController,
  verifyEmailController,
} from './auth.controller.js';

const router = Router();

router.post('/register', authRateLimiter, registerController);
router.post('/verify-email', authRateLimiter, verifyEmailController);
router.post('/resend-verification', authRateLimiter, resendVerificationController);
router.post('/login', authRateLimiter, loginController);
router.post('/forgot-password', authRateLimiter, forgotPasswordController);
router.post('/reset-password', authRateLimiter, resetPasswordController);

router.post('/logout', requireAuth, logoutController);
router.get('/me', requireAuth, meController);
router.post('/welcome-seen', requireAuth, markWelcomeSeenController);
router.patch('/profile', requireAuth, updateProfileController);
router.get('/sessions', requireAuth, listSessionsController);
router.delete('/sessions/:id', requireAuth, revokeSessionController);
router.delete('/account', requireAuth, deleteAccountController);

export default router;

