import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/modules/auth/services/auth.service';
import type { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../src/common/errors/AppError';
import { comparePassword, hashPassword } from '../src/modules/auth/utils/password';
import type { UserEntity } from '../src/modules/auth/types/user.entity';

function createUser(overrides: Partial<UserEntity> = {}): UserEntity {
  return {
    id: '5a12fd6f-d8c5-4c3d-a6a4-0cf9ab1b9a9e',
    name: 'Demo User',
    email: 'demo@example.com',
    password: 'hashed-password',
    emailVerified: true,
    emailVerificationOtpHash: null,
    emailVerificationOtpExpiresAt: null,
    emailVerificationAttempts: 0,
    emailVerificationLastSentAt: null,
    emailVerificationResendCount: 0,
    emailVerificationResendWindowStartedAt: null,
    createdAt: new Date('2026-12-03T00:00:00.000Z'),
    updatedAt: new Date('2026-12-03T00:00:00.000Z'),
    ...overrides,
  };
}

function createRepository(overrides: Partial<AuthRepository> = {}): AuthRepository {
  return {
    findByEmail: vi.fn().mockResolvedValue(null),
    findById: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockRejectedValue(new Error('Unexpected create call')),
    deleteUnverifiedUser: vi.fn().mockResolvedValue(undefined),
    claimVerificationResend: vi.fn().mockResolvedValue(false),
    incrementVerificationAttempts: vi.fn().mockResolvedValue(null),
    completeEmailVerification: vi.fn().mockResolvedValue(false),
    ...overrides,
  };
}

function createEmailSender() {
  return {
    sendVerificationCode: vi.fn().mockResolvedValue(undefined),
  };
}

describe('AuthService', () => {
  it('registers an unverified user and sends a code without creating a session', async () => {
    const emailSender = createEmailSender();
    const repository = createRepository({
      create: vi.fn().mockImplementation(async (data) =>
        createUser({
          name: data.name,
          email: data.email,
          password: data.password,
          emailVerified: data.emailVerified,
          emailVerificationOtpHash: data.emailVerificationOtpHash,
          emailVerificationOtpExpiresAt: data.emailVerificationOtpExpiresAt,
        }),
      ),
    });
    const service = new AuthService(repository, emailSender);

    const result = await service.register({
      name: 'Demo User',
      email: 'demo@example.com',
      password: 'StrongPassword123',
    });

    expect(result.user.email).toBe('demo@example.com');
    expect(result.user.emailVerified).toBe(false);
    expect(result.user.password).not.toBe('StrongPassword123');
    expect(await comparePassword('StrongPassword123', result.user.password)).toBe(true);
    expect(emailSender.sendVerificationCode).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'demo@example.com' }),
      expect.stringMatching(/^\d{6}$/),
    );
    expect(result).not.toHaveProperty('accessToken');
  });

  it('rejects a duplicate email', async () => {
    const existingUser = createUser();
    const repository = createRepository({
      findByEmail: vi.fn().mockResolvedValue(existingUser),
    });
    const service = new AuthService(repository, createEmailSender());

    await expect(
      service.register({
        name: 'Demo User',
        email: 'demo@example.com',
        password: 'StrongPassword123',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('rejects invalid login credentials without distinguishing the failure', async () => {
    const passwordHash = await hashPassword('StrongPassword123');
    const repository = createRepository({
      findByEmail: vi.fn().mockResolvedValue(createUser({ password: passwordHash })),
    });
    const service = new AuthService(repository, createEmailSender());

    await expect(
      service.login({
        email: 'demo@example.com',
        password: 'WrongPassword123',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('logs in a user with valid credentials', async () => {
    const passwordHash = await hashPassword('StrongPassword123');
    const repository = createRepository({
      findByEmail: vi.fn().mockResolvedValue(createUser({ password: passwordHash })),
    });
    const service = new AuthService(repository, createEmailSender());

    const result = await service.login({
      email: 'demo@example.com',
      password: 'StrongPassword123',
    });

    expect(result.user.email).toBe('demo@example.com');
    expect(result.accessToken).toBeTruthy();
  });

  it('rejects a valid-password login until email verification is complete', async () => {
    const passwordHash = await hashPassword('StrongPassword123');
    const repository = createRepository({
      findByEmail: vi
        .fn()
        .mockResolvedValue(createUser({ password: passwordHash, emailVerified: false })),
    });
    const service = new AuthService(repository, createEmailSender());

    await expect(
      service.login({
        email: 'demo@example.com',
        password: 'StrongPassword123',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
