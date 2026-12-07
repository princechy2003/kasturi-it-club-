// Minimal email sender. If SMTP_HOST is configured, sends a real
// email via nodemailer. Otherwise (fresh installs, local dev, or a
// club that hasn't set up SMTP yet), it logs the message to the
// server console instead of failing the request — the same
// "functional but flags the follow-up" pattern the README already
// uses for Firebase push notifications.
import nodemailer from 'nodemailer';

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST) return null;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  return transporter;
}

/**
 * @param {{to: string, subject: string, text: string, html?: string}} msg
 * @returns {Promise<{delivered: boolean}>}
 */
export async function sendMail(msg) {
  const t = getTransporter();
  if (!t) {
    console.log('[email:dev-fallback] SMTP not configured — printing message instead of sending it.');
    console.log(`  To:      ${msg.to}`);
    console.log(`  Subject: ${msg.subject}`);
    console.log(`  Body:    ${msg.text}`);
    return { delivered: false };
  }
  await t.sendMail({
    from: process.env.SMTP_FROM || `"KITC Club OS" <no-reply@${process.env.SMTP_HOST}>`,
    ...msg,
  });
  return { delivered: true };
}
