import { ConflictError, NotFoundError, UnauthorizedError } from '../../../common/errors/AppError';
import type { AuthRepository } from '../repositories/auth.repository';
import type { RegisterInput, LoginInput } from '../dto/auth.validation';
import { comparePassword, hashPassword } from '../utils/password';
import { signAccessToken } from '../utils/jwt';
import type { UserEntity } from '../types/user.entity';

export class AuthService {
  constructor(private readonly repository: AuthRepository) {}

  async register(input: RegisterInput): Promise<{ user: UserEntity; accessToken: string }> {
    const existingUser = await this.repository.findByEmail(input.email);
    if (existingUser) {
      throw new ConflictError('An account with this email already exists');
    }

    const password = await hashPassword(input.password);
    const user = await this.repository.create({
      name: input.name,
      email: input.email,
      password,
    });

    return {
      user,
      accessToken: signAccessToken(user.id),
    };
  }

  async login(input: LoginInput): Promise<{ user: UserEntity; accessToken: string }> {
    const invalidCredentialsMessage = 'Invalid email or password';
    const user = await this.repository.findByEmail(input.email);

    if (!user) {
      throw new UnauthorizedError(invalidCredentialsMessage);
    }

    const passwordMatches = await comparePassword(input.password, user.password);
    if (!passwordMatches) {
      throw new UnauthorizedError(invalidCredentialsMessage);
    }

    return {
      user,
      accessToken: signAccessToken(user.id),
    };
  }

  async getCurrentUser(userId: string): Promise<UserEntity> {
    const user = await this.repository.findById(userId);
    if (!user) {
      throw new NotFoundError('Authenticated user not found');
    }
    return user;
  }
}
