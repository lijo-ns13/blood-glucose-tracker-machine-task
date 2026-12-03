import type { Request, Response } from 'express';
import type { AuthService } from '../services/auth.service';
import type { LoginInput, RegisterInput } from '../dto/auth.validation';
import { toSafeUserDto } from '../mappers/auth.mapper';

export class AuthController {
  constructor(private readonly service: AuthService) {}

  async register(request: Request, response: Response): Promise<void> {
    const input = request.body as RegisterInput;
    const { user, accessToken } = await this.service.register(input);

    response.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        user: toSafeUserDto(user),
        accessToken,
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
