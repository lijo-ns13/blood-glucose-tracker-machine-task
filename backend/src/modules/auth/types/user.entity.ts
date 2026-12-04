export interface UserEntity {
  id: string;
  name: string;
  email: string;
  password: string;
  emailVerified: boolean;
  emailVerificationOtpHash: string | null;
  emailVerificationOtpExpiresAt: Date | null;
  emailVerificationAttempts: number;
  emailVerificationLastSentAt: Date | null;
  emailVerificationResendCount: number;
  emailVerificationResendWindowStartedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
