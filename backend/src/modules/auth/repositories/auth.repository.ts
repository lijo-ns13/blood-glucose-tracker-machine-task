import { Prisma } from '@prisma/client';
import { prisma } from '../../../config/database';
import { ConflictError } from '../../../common/errors/AppError';
import type { UserEntity } from '../types/user.entity';

export interface AuthRepository {
  findByEmail(email: string): Promise<UserEntity | null>;
  findById(id: string): Promise<UserEntity | null>;
  create(data: {
    name: string;
    email: string;
    password: string;
    emailVerified: false;
    emailVerificationOtpHash: string;
    emailVerificationOtpExpiresAt: Date;
    emailVerificationLastSentAt: Date;
    emailVerificationResendWindowStartedAt: Date;
  }): Promise<UserEntity>;
  deleteUnverifiedUser(id: string): Promise<void>;
  claimVerificationResend(input: {
    userId: string;
    otpHash: string;
    expiresAt: Date;
    sentAt: Date;
    cooldownMs: number;
    maxResendsPerHour: number;
  }): Promise<boolean>;
  incrementVerificationAttempts(input: {
    userId: string;
    otpHash: string;
    now: Date;
    maxAttempts: number;
  }): Promise<number | null>;
  completeEmailVerification(input: {
    userId: string;
    otpHash: string;
    now: Date;
    maxAttempts: number;
  }): Promise<boolean>;
}

export class PrismaAuthRepository implements AuthRepository {
  async findByEmail(email: string): Promise<UserEntity | null> {
    return prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<UserEntity | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async create(data: Parameters<AuthRepository['create']>[0]): Promise<UserEntity> {
    try {
      return await prisma.user.create({ data });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }
  }

  async deleteUnverifiedUser(id: string): Promise<void> {
    await prisma.user.deleteMany({ where: { id, emailVerified: false } });
  }

  async claimVerificationResend(input: {
    userId: string;
    otpHash: string;
    expiresAt: Date;
    sentAt: Date;
    cooldownMs: number;
    maxResendsPerHour: number;
  }): Promise<boolean> {
    const cooldownBefore = new Date(input.sentAt.getTime() - input.cooldownMs);
    const windowBefore = new Date(input.sentAt.getTime() - 60 * 60 * 1000);
    const notRecentlySent = {
      OR: [
        { emailVerificationLastSentAt: null },
        { emailVerificationLastSentAt: { lte: cooldownBefore } },
      ],
    };
    const updateData = {
      emailVerificationOtpHash: input.otpHash,
      emailVerificationOtpExpiresAt: input.expiresAt,
      emailVerificationAttempts: 0,
      emailVerificationLastSentAt: input.sentAt,
    };

    const activeWindowUpdate = await prisma.user.updateMany({
      where: {
        id: input.userId,
        emailVerified: false,
        emailVerificationResendWindowStartedAt: { gt: windowBefore },
        emailVerificationResendCount: { lt: input.maxResendsPerHour },
        AND: [notRecentlySent],
      },
      data: {
        ...updateData,
        emailVerificationResendCount: { increment: 1 },
      },
    });

    if (activeWindowUpdate.count === 1) {
      return true;
    }

    const newWindowUpdate = await prisma.user.updateMany({
      where: {
        id: input.userId,
        emailVerified: false,
        AND: [
          notRecentlySent,
          {
            OR: [
              { emailVerificationResendWindowStartedAt: null },
              { emailVerificationResendWindowStartedAt: { lte: windowBefore } },
            ],
          },
        ],
      },
      data: {
        ...updateData,
        emailVerificationResendCount: 1,
        emailVerificationResendWindowStartedAt: input.sentAt,
      },
    });

    return newWindowUpdate.count === 1;
  }

  async incrementVerificationAttempts(input: {
    userId: string;
    otpHash: string;
    now: Date;
    maxAttempts: number;
  }): Promise<number | null> {
    const updated = await prisma.user.updateMany({
      where: {
        id: input.userId,
        emailVerified: false,
        emailVerificationOtpHash: input.otpHash,
        emailVerificationOtpExpiresAt: { gt: input.now },
        emailVerificationAttempts: { lt: input.maxAttempts },
      },
      data: { emailVerificationAttempts: { increment: 1 } },
    });

    if (updated.count !== 1) {
      return null;
    }

    const state = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { emailVerificationAttempts: true },
    });
    return state?.emailVerificationAttempts ?? null;
  }

  async completeEmailVerification(input: {
    userId: string;
    otpHash: string;
    now: Date;
    maxAttempts: number;
  }): Promise<boolean> {
    const updated = await prisma.user.updateMany({
      where: {
        id: input.userId,
        emailVerified: false,
        emailVerificationOtpHash: input.otpHash,
        emailVerificationOtpExpiresAt: { gt: input.now },
        emailVerificationAttempts: { lt: input.maxAttempts },
      },
      data: {
        emailVerified: true,
        emailVerificationOtpHash: null,
        emailVerificationOtpExpiresAt: null,
        emailVerificationAttempts: 0,
        emailVerificationLastSentAt: null,
        emailVerificationResendCount: 0,
        emailVerificationResendWindowStartedAt: null,
      },
    });

    return updated.count === 1;
  }
}
