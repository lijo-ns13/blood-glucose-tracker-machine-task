import 'dotenv/config';
import { z } from 'zod';

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),
    REDIS_HOST: z.string().min(1).default('localhost'),
    REDIS_PORT: z.coerce.number().int().positive().max(65535).default(6379),
    REDIS_PASSWORD: z.string().default(''),
    APP_TIMEZONE: z
      .string()
      .min(1)
      .default('Asia/Kolkata')
      .refine((value) => {
        try {
          new Intl.DateTimeFormat('en-US', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, 'APP_TIMEZONE must be a valid IANA timezone'),
    REMINDER_MORNING_TIME: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .default('10:00'),
    REMINDER_AFTER_BREAKFAST_TIME: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .default('11:00'),
    REMINDER_AFTER_LUNCH_TIME: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .default('15:00'),
    REMINDER_AFTER_DINNER_TIME: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .default('21:00'),
    SMTP_HOST: z.string().default(''),
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
    SMTP_USER: z.string().default(''),
    SMTP_PASSWORD: z.string().default(''),
    SMTP_FROM: z.union([z.string().email(), z.literal('')]).default(''),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_EXPIRES_IN: z.string().min(1).default('1h'),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    CLIENT_URL: z.string().url().default('http://localhost:5173'),
  })
  .superRefine((configuration, context) => {
    const smtpValues = [
      configuration.SMTP_HOST,
      configuration.SMTP_USER,
      configuration.SMTP_PASSWORD,
      configuration.SMTP_FROM,
    ];
    const configuredValues = smtpValues.filter((value) => value.length > 0).length;

    if (configuredValues !== 0 && configuredValues !== smtpValues.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM must be configured together',
      });
    }
  });

const result = environmentSchema.safeParse(process.env);

if (!result.success) {
  const details = result.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = result.data;
