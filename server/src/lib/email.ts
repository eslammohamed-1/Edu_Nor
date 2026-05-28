import { Resend } from 'resend';
import type { Env } from '../env.js';

export interface SendEmailPayload {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

let resendInstance: Resend | null = null;

export async function sendEmail(env: Env, payload: SendEmailPayload): Promise<void> {
  if (env.RESEND_API_KEY) {
    if (!resendInstance) resendInstance = new Resend(env.RESEND_API_KEY);
    
    try {
      await resendInstance.emails.send({
        from: `EduNor <${env.RESEND_FROM_EMAIL}>`,
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
        html: payload.html || payload.text
      });
      return;
    } catch (e) {
      console.error('[email] فشل الإرسال عبر Resend:', e);
      // Fallback to console
    }
  }

  // Fallback / Development logging
  const preview = payload.text.slice(0, 500);
  console.log(
    `[email] to=${payload.to} subject=${payload.subject}\n---\n${preview}${payload.text.length > 500 ? '…' : ''}\n---`
  );
}
