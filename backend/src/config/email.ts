import nodemailer, { type Transporter } from 'nodemailer';
import { env } from './env';

let sharedTransporter: Transporter | undefined;

export function getEmailTransporter(): Transporter {
  if (!env.SMTP_USER || !env.SMTP_PASSWORD || !env.SMTP_FROM) {
    throw new Error('SMTP_USER, SMTP_PASSWORD, and SMTP_FROM must be configured to send email');
  }

  if (!sharedTransporter) {
    sharedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASSWORD,
      },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 60_000,
    });
  }

  return sharedTransporter;
}

export async function verifyEmailTransporter(): Promise<void> {
  await getEmailTransporter().verify();
}

export function closeEmailTransporter(): void {
  sharedTransporter?.close();
  sharedTransporter = undefined;
}
