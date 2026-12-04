import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../../config/env';
import type { ReminderEmail, ReminderEmailSender } from '../reminder.types';
import { createReadingReminderTemplate } from '../templates/reading-reminder.template';

export function createEmailTransporter(): Transporter {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD || !env.SMTP_FROM) {
    throw new Error(
      'SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM are required to run the reminder worker',
    );
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASSWORD,
    },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  });
}

export class EmailService implements ReminderEmailSender {
  constructor(
    private readonly transporter: Pick<Transporter, 'sendMail'> = createEmailTransporter(),
  ) {}

  async sendReadingReminder(reminder: ReminderEmail): Promise<void> {
    const template = createReadingReminderTemplate(reminder.user, reminder.slot, reminder.date);
    await this.transporter.sendMail({
      from: env.SMTP_FROM,
      to: reminder.user.email,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
  }
}
