import type { Transporter } from 'nodemailer';
import { getEmailTransporter } from '../../../config/email';
import { env } from '../../../config/env';
import type { ReminderEmail, ReminderEmailSender } from '../reminder.types';
import { createReadingReminderTemplate } from '../templates/reading-reminder.template';

export class EmailService implements ReminderEmailSender {
  constructor(private readonly transporter?: Pick<Transporter, 'sendMail'>) {}

  async sendReadingReminder(reminder: ReminderEmail): Promise<void> {
    const template = createReadingReminderTemplate(reminder.user, reminder.slot, reminder.date);
    const transporter = this.transporter ?? getEmailTransporter();
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to: reminder.user.email,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
  }
}
