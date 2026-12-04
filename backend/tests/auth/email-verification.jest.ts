import { describe, expect, it, jest } from '@jest/globals';
import { ServiceUnavailableError, UnauthorizedError } from '../../src/common/errors/AppError';
import { env } from '../../src/config/env';
import type { AuthRepository } from '../../src/modules/auth/repositories/auth.repository';
import { AuthService } from '../../src/modules/auth/services/auth.service';
import type { EmailVerificationEmailSender } from '../../src/modules/auth/services/email-verification-email.service';
import type { UserEntity } from '../../src/modules/auth/types/user.entity';
import { hashEmailVerificationOtp } from '../../src/modules/auth/utils/email-verification-otp';

const now = new Date('2026-12-04T12:00:00.000Z');
const email = 'person@example.com';
const validOtp = '012345';

function createUser(overrides: Partial<UserEntity> = {}): UserEntity {
  return {
    id: 'c0d3a2aa-2189-4c73-b56b-9a4f03991234',
    name: 'Test User',
    email,
    password: 'hashed-password',
    emailVerified: false,
    emailVerificationOtpHash: hashEmailVerificationOtp(email, validOtp),
    emailVerificationOtpExpiresAt: new Date(now.getTime() + 5 * 60_000),
    emailVerificationAttempts: 0,
    emailVerificationLastSentAt: now,
    emailVerificationResendCount: 0,
    emailVerificationResendWindowStartedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createRepository(overrides: Partial<AuthRepository> = {}): AuthRepository {
  return {
    findByEmail: jest.fn<AuthRepository['findByEmail']>().mockResolvedValue(null),
    findById: jest.fn<AuthRepository['findById']>().mockResolvedValue(null),
    create: jest
      .fn<AuthRepository['create']>()
      .mockRejectedValue(new Error('Unexpected create call')),
    deleteUnverifiedUser: jest.fn<AuthRepository['deleteUnverifiedUser']>().mockResolvedValue(),
    claimVerificationResend: jest
      .fn<AuthRepository['claimVerificationResend']>()
      .mockResolvedValue(false),
    incrementVerificationAttempts: jest
      .fn<AuthRepository['incrementVerificationAttempts']>()
      .mockResolvedValue(null),
    completeEmailVerification: jest
      .fn<AuthRepository['completeEmailVerification']>()
      .mockResolvedValue(false),
    ...overrides,
  };
}

function createEmailSender(): EmailVerificationEmailSender & {
  sendVerificationCode: jest.Mock<EmailVerificationEmailSender['sendVerificationCode']>;
} {
  return {
    sendVerificationCode: jest
      .fn<EmailVerificationEmailSender['sendVerificationCode']>()
      .mockResolvedValue(),
  };
}

function createService(repository: AuthRepository, emailSender = createEmailSender()): AuthService {
  return new AuthService(
    repository,
    emailSender,
    () => now,
    () => validOtp,
  );
}

describe('email verification', () => {
  it('creates an unverified registration, sends a six-digit code, and returns no access token', async () => {
    const user = createUser();
    const repository = createRepository({
      create: jest.fn<AuthRepository['create']>().mockResolvedValue(user),
    });
    const emailSender = createEmailSender();
    const service = createService(repository, emailSender);

    const result = await service.register({
      name: user.name,
      email,
      password: 'StrongPassword123',
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ emailVerified: false, email }),
    );
    const storedRegistration = jest.mocked(repository.create).mock.calls[0]?.[0];
    expect(storedRegistration?.emailVerificationOtpHash).not.toBe(validOtp);
    expect(emailSender.sendVerificationCode).toHaveBeenCalledWith(user, validOtp);
    expect(result).not.toHaveProperty('accessToken');
  });

  it('verifies a valid code and atomically completes verification', async () => {
    const user = createUser();
    const repository = createRepository({
      findByEmail: jest.fn<AuthRepository['findByEmail']>().mockResolvedValue(user),
      completeEmailVerification: jest
        .fn<AuthRepository['completeEmailVerification']>()
        .mockResolvedValue(true),
    });

    await expect(
      createService(repository).verifyEmail({ email, otp: validOtp }),
    ).resolves.toBeUndefined();
    expect(repository.completeEmailVerification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: user.id, otpHash: user.emailVerificationOtpHash }),
    );
  });

  it('records incorrect attempts and locks the code without revealing account state', async () => {
    const user = createUser();
    const repository = createRepository({
      findByEmail: jest.fn<AuthRepository['findByEmail']>().mockResolvedValue(user),
      incrementVerificationAttempts: jest
        .fn<AuthRepository['incrementVerificationAttempts']>()
        .mockResolvedValue(env.OTP_MAX_ATTEMPTS),
    });

    await expect(
      createService(repository).verifyEmail({ email, otp: '999999' }),
    ).rejects.toMatchObject({
      message: 'The verification code is invalid or has expired.',
    });
    expect(repository.incrementVerificationAttempts).toHaveBeenCalledTimes(1);
  });

  it('rejects expired OTPs without incrementing attempts', async () => {
    const repository = createRepository({
      findByEmail: jest
        .fn<AuthRepository['findByEmail']>()
        .mockResolvedValue(createUser({ emailVerificationOtpExpiresAt: now })),
    });

    await expect(
      createService(repository).verifyEmail({ email, otp: validOtp }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(repository.incrementVerificationAttempts).not.toHaveBeenCalled();
  });

  it('does not disclose account existence during resend and does not send duplicate codes', async () => {
    const emailSender = createEmailSender();
    const repository = createRepository({
      findByEmail: jest.fn<AuthRepository['findByEmail']>().mockResolvedValue(createUser()),
      claimVerificationResend: jest
        .fn<AuthRepository['claimVerificationResend']>()
        .mockResolvedValue(false),
    });

    await expect(
      createService(repository, emailSender).resendVerification({ email }),
    ).resolves.toBeUndefined();
    expect(emailSender.sendVerificationCode).not.toHaveBeenCalled();

    const unknownUserService = createService(createRepository(), createEmailSender());
    await expect(unknownUserService.resendVerification({ email })).resolves.toBeUndefined();
  });

  it('removes a newly-created account and reports failure when registration email delivery fails', async () => {
    const user = createUser();
    const repository = createRepository({
      create: jest.fn<AuthRepository['create']>().mockResolvedValue(user),
    });
    const emailSender = createEmailSender();
    emailSender.sendVerificationCode.mockRejectedValue(new Error('SMTP unavailable'));

    await expect(
      createService(repository, emailSender).register({
        name: user.name,
        email,
        password: 'StrongPassword123',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
    expect(repository.deleteUnverifiedUser).toHaveBeenCalledWith(user.id);
  });

  it('does not allow a verified user to reuse an OTP', async () => {
    const repository = createRepository({
      findByEmail: jest
        .fn<AuthRepository['findByEmail']>()
        .mockResolvedValue(createUser({ emailVerified: true })),
    });

    await expect(
      createService(repository).verifyEmail({ email, otp: validOtp }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('does not send verification email to already verified accounts on resend', async () => {
    const emailSender = createEmailSender();
    const repository = createRepository({
      findByEmail: jest
        .fn<AuthRepository['findByEmail']>()
        .mockResolvedValue(createUser({ emailVerified: true })),
    });

    await createService(repository, emailSender).resendVerification({ email });
    expect(emailSender.sendVerificationCode).not.toHaveBeenCalled();
    expect(repository.claimVerificationResend).not.toHaveBeenCalled();
  });

  it('sends a replacement OTP only after the repository grants the resend claim', async () => {
    const user = createUser();
    const emailSender = createEmailSender();
    const repository = createRepository({
      findByEmail: jest.fn<AuthRepository['findByEmail']>().mockResolvedValue(user),
      claimVerificationResend: jest
        .fn<AuthRepository['claimVerificationResend']>()
        .mockResolvedValue(true),
    });

    await createService(repository, emailSender).resendVerification({ email });

    expect(repository.claimVerificationResend).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: user.id,
        sentAt: now,
        maxResendsPerHour: env.OTP_MAX_RESENDS_PER_HOUR,
      }),
    );
    expect(emailSender.sendVerificationCode).toHaveBeenCalledWith(user, validOtp);
  });
});
