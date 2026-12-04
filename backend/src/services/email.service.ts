export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  idempotencyKey?: string;
}

export interface EmailSendResult {
  id?: string;
}

export interface EmailSender {
  isConfigured(): boolean;
  verifyConnection(): Promise<void>;
  sendMail(message: EmailMessage): Promise<EmailSendResult | void>;
}

export interface ResendConfig {
  apiKey?: string;
  from?: string;
  replyTo?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

const DEFAULT_RESEND_BASE_URL = 'https://api.resend.com';
const DEFAULT_TIMEOUT_MS = 10_000;

export function isResendConfigured(config: Pick<ResendConfig, 'apiKey' | 'from'>): boolean {
  const apiKey = config.apiKey?.trim() ?? '';
  const from = config.from?.trim() ?? '';
  return Boolean(
    apiKey &&
      !apiKey.includes('REPLACE_WITH') &&
      apiKey !== 'RESEND_API_KEY' &&
      from &&
      !from.includes('no-reply@example.com'),
  );
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderBrandedEmailHtml(options: {
  heading: string;
  paragraphs: string[];
  actionLabel?: string;
  actionUrl?: string;
  footerNote?: string;
}): string {
  const paragraphsHtml = options.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1e293b;">${escapeHtml(p)}</p>`,
    )
    .join('');

  const actionHtml =
    options.actionLabel && options.actionUrl
      ? `<div style="margin:24px 0;">
          <a href="${escapeHtml(options.actionUrl)}" style="display:inline-block;padding:12px 24px;background-color:#0b7c86;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;border-radius:9999px;">
            ${escapeHtml(options.actionLabel)}
          </a>
        </div>`
      : '';

  const footerHtml = options.footerNote
    ? `<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#64748b;">${escapeHtml(options.footerNote)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background-color:#f5fbfb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d5ebeb;border-radius:16px;overflow:hidden;">
    <div style="background:#0b7c86;padding:20px 24px;color:#ffffff;">
      <div style="font-size:18px;font-weight:700;letter-spacing:0.2px;">ilajsathi.com</div>
      <div style="font-size:13px;opacity:0.9;margin-top:2px;">Affordable Healthcare for All</div>
    </div>
    <div style="padding:24px;">
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f2336;">${escapeHtml(options.heading)}</h1>
      ${paragraphsHtml}
      ${actionHtml}
      ${footerHtml}
    </div>
  </div>
</body>
</html>`;
}

function extractSenderDomain(fromAddress: string): string | null {
  const emailMatch = fromAddress.match(/<([^>]+)>/)?.[1] ?? fromAddress;
  const atIndex = emailMatch.lastIndexOf('@');
  if (atIndex === -1) return null;
  return emailMatch.slice(atIndex + 1).trim().toLowerCase() || null;
}

interface ResendErrorBody {
  message?: unknown;
  name?: unknown;
}

async function parseResendErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ResendErrorBody;
    if (typeof body.message === 'string' && body.message.trim()) {
      return body.message.trim();
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      return body.name.trim();
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return `HTTP ${response.status}`;
}

export class ResendEmailService implements EmailSender {
  private readonly apiKey: string;
  private readonly fromAddress: string;
  private readonly replyTo?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly configured: boolean;

  constructor(config: ResendConfig) {
    this.apiKey = config.apiKey?.trim() ?? '';
    this.fromAddress = config.from?.trim() || 'no-reply@example.com';
    this.replyTo = config.replyTo?.trim() || undefined;
    this.baseUrl = (config.baseUrl ?? DEFAULT_RESEND_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = config.fetchFn ?? fetch;
    this.configured = isResendConfigured({ apiKey: this.apiKey, from: this.fromAddress });
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async verifyConnection(): Promise<void> {
    if (!this.configured) {
      throw new Error('Resend email delivery is not configured.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(`${this.baseUrl}/domains`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        const detail = await parseResendErrorMessage(response);
        if (detail.toLowerCase().includes('only send emails')) {
          // Valid sending-only Resend API key; /domains requires full access.
          return;
        }
        throw new Error(`Resend authentication failed: ${detail}`);
      }
      if (response.status === 429) {
        throw new Error('Resend rate limit exceeded while checking configuration.');
      }
      if (!response.ok) {
        const detail = await parseResendErrorMessage(response);
        throw new Error(`Resend configuration check failed: ${detail}`);
      }

      const payload = (await response.json()) as {
        data?: Array<{ name?: string; status?: string }>;
      };
      const senderDomain = extractSenderDomain(this.fromAddress);
      if (senderDomain && Array.isArray(payload.data)) {
        const matched = payload.data.find(
          (d) => typeof d.name === 'string' && d.name.toLowerCase() === senderDomain,
        );
        if (matched && matched.status && matched.status.toLowerCase() !== 'verified') {
          throw new Error(
            `Resend sender domain "${senderDomain}" is not verified (status: ${matched.status}).`,
          );
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Resend configuration check timed out.');
      }
      if (err instanceof Error) {
        throw err;
      }
      throw new Error('Resend configuration check failed.');
    } finally {
      clearTimeout(timer);
    }
  }

  async sendMail(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.configured) {
      throw new Error('Resend email delivery is not configured.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (message.idempotencyKey) {
        headers['Idempotency-Key'] = message.idempotencyKey;
      }

      const replyToAddress = message.replyTo || this.replyTo;
      const response = await this.fetchFn(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          from: this.fromAddress,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
          ...(replyToAddress ? { reply_to: replyToAddress } : {}),
        }),
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        const detail = await parseResendErrorMessage(response);
        throw new Error(`Resend authentication failed: ${detail}`);
      }
      if (response.status === 429) {
        throw new Error('Resend rate limit exceeded. Please retry shortly.');
      }
      if (response.status === 400 || response.status === 422) {
        const detail = await parseResendErrorMessage(response);
        throw new Error(`Resend rejected email request: ${detail}`);
      }
      if (!response.ok) {
        const detail = await parseResendErrorMessage(response);
        throw new Error(`Resend service unavailable: ${detail}`);
      }

      const body = (await response.json()) as { id?: unknown };
      if (typeof body.id !== 'string' || !body.id.trim()) {
        throw new Error('Resend returned an unexpected response without a message ID.');
      }

      return { id: body.id };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Resend email request timed out.');
      }
      if (err instanceof Error) {
        throw err;
      }
      throw new Error('Network error while contacting Resend email API.');
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createEmailServiceFromEnv(): EmailSender {
  return new ResendEmailService({
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM,
    replyTo: process.env.EMAIL_REPLY_TO,
  });
}
