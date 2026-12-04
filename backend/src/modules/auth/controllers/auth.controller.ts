import type { Request, Response } from 'express';
import type { AuthService } from '../services/auth.service';
import { env } from '../../../config/env';
import type {
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  VerifyEmailInput,
} from '../dto/auth.validation';
import { toSafeUserDto } from '../mappers/auth.mapper';

export class AuthController {
  constructor(private readonly service: AuthService) {}

  async register(request: Request, response: Response): Promise<void> {
    const input = request.body as RegisterInput;
    const { user } = await this.service.register(input);

    response.status(201).json({
      success: true,
      message: 'Verification code sent. Please check your email.',
      data: {
        user: toSafeUserDto(user),
        expiresInMinutes: env.OTP_EXPIRY_MINUTES,
        resendCooldownSeconds: env.OTP_RESEND_COOLDOWN_SECONDS,
      },
    });
  }

  async verifyEmail(request: Request, response: Response): Promise<void> {
    const input = request.body as VerifyEmailInput;
    await this.service.verifyEmail(input);
    response.status(200).json({
      success: true,
      message: 'Email verified successfully. You can now sign in.',
      data: {},
    });
  }

  async resendVerification(request: Request, response: Response): Promise<void> {
    const input = request.body as ResendVerificationInput;
    await this.service.resendVerification(input);
    response.status(202).json({
      success: true,
      message: 'If an unverified account exists for this email, a code will be sent.',
      data: {
        expiresInMinutes: env.OTP_EXPIRY_MINUTES,
        resendCooldownSeconds: env.OTP_RESEND_COOLDOWN_SECONDS,
      },
    });
  }

  async login(request: Request, response: Response): Promise<void> {
    const input = request.body as LoginInput;
    const { user, accessToken } = await this.service.login(input);

    response.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: toSafeUserDto(user),
        accessToken,
      },
    });
  }

  async me(request: Request, response: Response): Promise<void> {
    if (!request.authenticatedUserId) {
      throw new Error('Authenticated user ID was not attached');
    }

    const user = await this.service.getCurrentUser(request.authenticatedUserId);
    response.status(200).json({
      success: true,
      message: 'Authenticated user retrieved successfully',
      data: {
        user: toSafeUserDto(user),
      },
    });
  }
}
