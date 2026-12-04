import { z } from 'zod';

const emailSchema = z
  .string()
  .trim()
  .email('Please provide a valid email address.')
  .transform((email) => email.toLowerCase());

export const registerSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(100, 'Name must not exceed 100 characters.')
      .transform((name) => name.replace(/\s+/g, ' ')),
    email: emailSchema,
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128, 'Password must not exceed 128 characters'),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required.').max(128, 'Password is too long.'),
  }),
});

export const verifyEmailSchema = z.object({
  body: z.object({
    email: emailSchema,
    otp: z.string().regex(/^\d{6}$/, 'Enter the six-digit verification code.'),
  }),
});

export const resendVerificationSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

export type RegisterInput = z.infer<typeof registerSchema>['body'];
export type LoginInput = z.infer<typeof loginSchema>['body'];
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>['body'];
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>['body'];
