import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../../../common/errors/AppError';
import { logger } from '../../../config/logger';
import { env } from '../../../config/env';
import type { AuthRepository } from '../repositories/auth.repository';
import type {
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  VerifyEmailInput,
} from '../dto/auth.validation';
import { comparePassword, hashPassword } from '../utils/password';
import { signAccessToken } from '../utils/jwt';
import type { UserEntity } from '../types/user.entity';
import {
  generateEmailVerificationOtp,
  hashEmailVerificationOtp,
  verifyEmailVerificationOtp,
} from '../utils/email-verification-otp';
import type { EmailVerificationEmailSender } from './email-verification-email.service';

const invalidCredentialsMessage = 'Invalid email or password';
const invalidVerificationMessage = 'The verification code is invalid or has expired.';

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly emailSender: EmailVerificationEmailSender,
    private readonly now: () => Date = () => new Date(),
    private readonly generateOtp: () => string = generateEmailVerificationOtp,
  ) {}

  async register(input: RegisterInput): Promise<{ user: UserEntity }> {
    const existingUser = await this.repository.findByEmail(input.email);
    if (existingUser) {
      throw new ConflictError('An account with this email already exists');
    }

    const now = this.now();
    const otp = this.generateOtp();
    const password = await hashPassword(input.password);
    const user = await this.repository.create({
      name: input.name,
      email: input.email,
      password,
      emailVerified: false,
      emailVerificationOtpHash: hashEmailVerificationOtp(input.email, otp),
      emailVerificationOtpExpiresAt: new Date(now.getTime() + env.OTP_EXPIRY_MINUTES * 60_000),
      emailVerificationLastSentAt: now,
      emailVerificationResendWindowStartedAt: now,
    });

    try {
      await this.emailSender.sendVerificationCode(user, otp);
    } catch (error: unknown) {
      try {
        await this.repository.deleteUnverifiedUser(user.id);
      } catch (cleanupError: unknown) {
        logger.error(
          { userId: user.id, errorType: errorType(cleanupError) },
          'Unable to remove a registration after verification email delivery failed',
        );
      }

      logger.error(
        { userId: user.id, errorType: errorType(error) },
        'Unable to deliver registration verification email',
      );
      throw new ServiceUnavailableError(
        'We could not send a verification email. Please try again.',
        'VERIFICATION_EMAIL_FAILED',
      );
    }

    return { user };
  }

  async login(input: LoginInput): Promise<{ user: UserEntity; accessToken: string }> {
    const user = await this.repository.findByEmail(input.email);

    if (!user) {
      throw new UnauthorizedError(invalidCredentialsMessage);
    }

    const passwordMatches = await comparePassword(input.password, user.password);
    if (!passwordMatches) {
      throw new UnauthorizedError(invalidCredentialsMessage);
    }

    if (!user.emailVerified) {
      throw new ForbiddenError(
        'Please verify your email address before signing in.',
        'EMAIL_NOT_VERIFIED',
      );
    }

    return {
      user,
      accessToken: signAccessToken(user.id),
    };
  }

  async verifyEmail(input: VerifyEmailInput): Promise<void> {
    const user = await this.repository.findByEmail(input.email);
    if (
      !user ||
      user.emailVerified ||
      !user.emailVerificationOtpHash ||
      !user.emailVerificationOtpExpiresAt
    ) {
      throw new UnauthorizedError(invalidVerificationMessage);
    }

    if (user.emailVerificationAttempts >= env.OTP_MAX_ATTEMPTS) {
      throw new UnauthorizedError(invalidVerificationMessage);
    }

    const now = this.now();
    if (user.emailVerificationOtpExpiresAt <= now) {
      throw new UnauthorizedError(invalidVerificationMessage);
    }

    if (!verifyEmailVerificationOtp(input.email, input.otp, user.emailVerificationOtpHash)) {
      const attempts = await this.repository.incrementVerificationAttempts({
        userId: user.id,
        otpHash: user.emailVerificationOtpHash,
        now,
        maxAttempts: env.OTP_MAX_ATTEMPTS,
      });
      if (attempts !== null && attempts >= env.OTP_MAX_ATTEMPTS) {
        throw new UnauthorizedError(invalidVerificationMessage);
      }
      throw new UnauthorizedError(invalidVerificationMessage);
    }

    const verified = await this.repository.completeEmailVerification({
      userId: user.id,
      otpHash: user.emailVerificationOtpHash,
      now,
      maxAttempts: env.OTP_MAX_ATTEMPTS,
    });
    if (!verified) {
      throw new UnauthorizedError(invalidVerificationMessage);
    }
  }

  async resendVerification(input: ResendVerificationInput): Promise<void> {
    const user = await this.repository.findByEmail(input.email);
    if (!user || user.emailVerified) {
      return;
    }

    const now = this.now();
    const otp = this.generateOtp();
    const claimed = await this.repository.claimVerificationResend({
      userId: user.id,
      otpHash: hashEmailVerificationOtp(user.email, otp),
      expiresAt: new Date(now.getTime() + env.OTP_EXPIRY_MINUTES * 60_000),
      sentAt: now,
      cooldownMs: env.OTP_RESEND_COOLDOWN_SECONDS * 1000,
      maxResendsPerHour: env.OTP_MAX_RESENDS_PER_HOUR,
    });

    if (!claimed) {
      return;
    }

    try {
      await this.emailSender.sendVerificationCode(user, otp);
    } catch (error: unknown) {
      logger.error(
        { userId: user.id, errorType: errorType(error) },
        'Unable to deliver resent verification email',
      );
    }
  }

  async getCurrentUser(userId: string): Promise<UserEntity> {
    const user = await this.repository.findById(userId);
    if (!user) {
      throw new NotFoundError('Authenticated user not found');
    }
    return user;
  }
}
