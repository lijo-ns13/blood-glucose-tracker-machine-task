function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailVerificationTemplate {
  subject: string;
  text: string;
  html: string;
}

export function createEmailVerificationTemplate(
  name: string,
  otp: string,
  expiryMinutes: number,
): EmailVerificationTemplate {
  const safeName = escapeHtml(name);
  return {
    subject: 'Verify your Sweety account',
    text: `Hi ${name},\n\nYour Sweety verification code is ${otp}. It expires in ${expiryMinutes} minutes. If you did not create this account, you can ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;color:#243042;line-height:1.6;max-width:560px;margin:0 auto;padding:24px"><h1 style="color:#d94f70;font-size:24px">Verify your Sweety account</h1><p>Hi ${safeName},</p><p>Enter this code to verify your email address:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px;color:#243042">${otp}</p><p>This code expires in ${expiryMinutes} minutes. If you did not create this account, you can ignore this email.</p></div>`,
  };
}
