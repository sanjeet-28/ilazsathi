import nodemailer, { type Transporter } from 'nodemailer';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailSender {
  isConfigured(): boolean;
  verifyConnection(): Promise<void>;
  sendMail(message: EmailMessage): Promise<void>;
}

export interface SmtpConfig {
  host?: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from?: string;
}

export function isSmtpConfigured(config: SmtpConfig): boolean {
  return Boolean(
    config.host &&
      config.host !== 'smtp.example.com' &&
      config.user &&
      config.user !== 'SMTP_USERNAME' &&
      config.pass &&
      config.pass !== 'SMTP_PASSWORD' &&
      config.from,
  );
}

export class NodemailerEmailService implements EmailSender {
  private readonly transporter: Transporter | null;
  private readonly fromAddress: string;
  private readonly configured: boolean;

  constructor(config: SmtpConfig) {
    this.configured = isSmtpConfigured(config);
    this.fromAddress = config.from || 'no-reply@example.com';

    if (!this.configured) {
      this.transporter = null;
      return;
    }

    const useImplicitTls = config.port === 465 || config.secure;
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: useImplicitTls,
      requireTLS: !useImplicitTls,
      auth: {
        user: config.user,
        pass: config.pass,
      },
      tls: {
        rejectUnauthorized: true,
      },
    });
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async verifyConnection(): Promise<void> {
    if (!this.transporter || !this.configured) {
      throw new Error('Live SMTP delivery is not configured.');
    }
    await this.transporter.verify();
  }

  async sendMail(message: EmailMessage): Promise<void> {
    if (!this.transporter || !this.configured) {
      throw new Error('Live SMTP delivery is not configured.');
    }

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}

export function createEmailServiceFromEnv(): EmailSender {
  return new NodemailerEmailService({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.EMAIL_FROM,
  });
}
