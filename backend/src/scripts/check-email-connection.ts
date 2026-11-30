import 'dotenv/config';
import { createEmailServiceFromEnv } from '../services/email.service.js';

function getMissingSmtpVars(): string[] {
  const missing: string[] = [];
  const host = process.env.SMTP_HOST?.trim();
  const port = process.env.SMTP_PORT?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (!host || host === 'smtp.example.com') missing.push('SMTP_HOST');
  if (!port) missing.push('SMTP_PORT');
  if (!user || user === 'SMTP_USERNAME') missing.push('SMTP_USER');
  if (!pass || pass === 'SMTP_PASSWORD') missing.push('SMTP_PASS');
  if (!from || from.includes('no-reply@example.com')) missing.push('EMAIL_FROM');

  return missing;
}

async function checkEmailConnection(): Promise<void> {
  const missing = getMissingSmtpVars();
  const emailService = createEmailServiceFromEnv();

  if (!emailService.isConfigured() || missing.length > 0) {
    console.log(
      `Live SMTP delivery is not configured. Set the following variables in backend/.env: ${missing.join(', ') || 'SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM'}.`,
    );
    return;
  }

  try {
    await emailService.verifyConnection();
    console.log('SMTP connection verified successfully (TLS handshake OK; no email sent).');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown SMTP error';
    console.error(`SMTP verification failed: ${message}`);
    process.exitCode = 1;
  }
}

void checkEmailConnection();
