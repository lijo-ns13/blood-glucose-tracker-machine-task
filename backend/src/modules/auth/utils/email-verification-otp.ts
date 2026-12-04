import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../../../config/env';

export function generateEmailVerificationOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashEmailVerificationOtp(email: string, otp: string): string {
  return createHmac('sha256', env.JWT_SECRET)
    .update(`email-verification-otp\0${email.toLowerCase()}\0${otp}`)
    .digest('hex');
}

export function verifyEmailVerificationOtp(
  email: string,
  otp: string,
  storedHash: string,
): boolean {
  const candidate = Buffer.from(hashEmailVerificationOtp(email, otp), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
