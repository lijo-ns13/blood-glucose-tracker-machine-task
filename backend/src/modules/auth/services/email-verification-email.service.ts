import { env } from '../../../config/env';
import { getEmailTransporter } from '../../../config/email';
import { createEmailVerificationTemplate } from '../templates/email-verification.template';

export interface EmailVerificationRecipient {
  name: string;
  email: string;
}

export interface EmailVerificationEmailSender {
  sendVerificationCode(recipient: EmailVerificationRecipient, otp: string): Promise<void>;
}

export class EmailVerificationEmailService implements EmailVerificationEmailSender {
  async sendVerificationCode(recipient: EmailVerificationRecipient, otp: string): Promise<void> {
    const template = createEmailVerificationTemplate(recipient.name, otp, env.OTP_EXPIRY_MINUTES);
    await getEmailTransporter().sendMail({
      from: env.SMTP_FROM,
      to: recipient.email,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
  }
}
