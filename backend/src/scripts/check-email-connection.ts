import 'dotenv/config';
import { createEmailServiceFromEnv } from '../services/email.service.js';

function getMissingResendVars(): string[] {
  const missing: string[] = [];
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (!apiKey || apiKey.includes('REPLACE_WITH') || apiKey === 'RESEND_API_KEY') {
    missing.push('RESEND_API_KEY');
  }
  if (!from || from.includes('no-reply@example.com')) {
    missing.push('EMAIL_FROM');
  }

  return missing;
}

async function checkEmailConnection(): Promise<void> {
  const missing = getMissingResendVars();
  const emailService = createEmailServiceFromEnv();

  if (!emailService.isConfigured() || missing.length > 0) {
    console.log(
      `Resend email delivery is not configured. Set the following variables in backend/.env: ${missing.join(', ') || 'RESEND_API_KEY, EMAIL_FROM'}.`,
    );
    return;
  }

  try {
    await emailService.verifyConnection();
    console.log('Resend API configuration verified successfully (no email sent).');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown Resend error';
    console.error(`Resend verification failed: ${message}`);
    process.exitCode = 1;
  }
}

void checkEmailConnection();
