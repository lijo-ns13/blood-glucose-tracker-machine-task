import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/modules/auth/services/auth.service';
import type { AuthRepository } from '../src/modules/auth/repositories/auth.repository';
import { ConflictError, UnauthorizedError } from '../src/common/errors/AppError';
import { comparePassword, hashPassword } from '../src/modules/auth/utils/password';
import type { UserEntity } from '../src/modules/auth/types/user.entity';

function createUser(overrides: Partial<UserEntity> = {}): UserEntity {
  return {
    id: '5a12fd6f-d8c5-4c3d-a6a4-0cf9ab1b9a9e',
    name: 'Demo User',
    email: 'demo@example.com',
    password: 'hashed-password',
    createdAt: new Date('2026-12-03T00:00:00.000Z'),
    updatedAt: new Date('2026-12-03T00:00:00.000Z'),
    ...overrides,
  };
}

function createRepository(overrides: Partial<AuthRepository> = {}): AuthRepository {
  return {
    findByEmail: vi.fn().mockResolvedValue(null),
    findById: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
    ...overrides,
  };
}

describe('AuthService', () => {
  it('registers a new user with a hashed password', async () => {
    const repository = createRepository({
      create: vi.fn().mockImplementation(async (data) =>
        createUser({
          name: data.name,
          email: data.email,
          password: data.password,
        }),
      ),
    });
    const service = new AuthService(repository);

    const result = await service.register({
      name: 'Demo User',
      email: 'demo@example.com',
      password: 'StrongPassword123',
    });

    expect(result.user.email).toBe('demo@example.com');
    expect(result.user.password).not.toBe('StrongPassword123');
    expect(await comparePassword('StrongPassword123', result.user.password)).toBe(true);
    expect(result.accessToken).toBeTruthy();
  });

  it('rejects a duplicate email', async () => {
    const existingUser = createUser();
    const repository = createRepository({
      findByEmail: vi.fn().mockResolvedValue(existingUser),
    });
    const service = new AuthService(repository);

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
    const service = new AuthService(repository);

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
    const service = new AuthService(repository);

    const result = await service.login({
      email: 'demo@example.com',
      password: 'StrongPassword123',
    });

    expect(result.user.email).toBe('demo@example.com');
    expect(result.accessToken).toBeTruthy();
  });
});
