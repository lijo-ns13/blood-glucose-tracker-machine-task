import { Router } from 'express';
import { asyncHandler } from '../../../common/utils/asyncHandler';
import { validateRequest } from '../../../common/middleware/validateRequest';
import { authRateLimit, otpRateLimit } from '../../../common/middleware/rateLimit';
import { authenticate } from '../middleware/authenticate';
import { AuthController } from '../controllers/auth.controller';
import { AuthService } from '../services/auth.service';
import { PrismaAuthRepository } from '../repositories/auth.repository';
import {
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from '../dto/auth.validation';
import { EmailVerificationEmailService } from '../services/email-verification-email.service';

const router = Router();
const repository = new PrismaAuthRepository();
const service = new AuthService(repository, new EmailVerificationEmailService());
const controller = new AuthController(service);

router.post(
  '/register',
  authRateLimit,
  validateRequest(registerSchema),
  asyncHandler((request, response) => controller.register(request, response)),
);

router.post(
  '/login',
  authRateLimit,
  validateRequest(loginSchema),
  asyncHandler((request, response) => controller.login(request, response)),
);

router.post(
  '/verify-email',
  otpRateLimit,
  validateRequest(verifyEmailSchema),
  asyncHandler((request, response) => controller.verifyEmail(request, response)),
);

router.post(
  '/resend-verification',
  otpRateLimit,
  validateRequest(resendVerificationSchema),
  asyncHandler((request, response) => controller.resendVerification(request, response)),
);

router.get(
  '/me',
  authenticate,
  asyncHandler((request, response) => controller.me(request, response)),
);

export default router;
