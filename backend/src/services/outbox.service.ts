import { prisma } from '../config/prisma.js';
import type { AppointmentEmailEvent } from '../generated/prisma/enums.js';
import { renderBrandedEmailHtml, type EmailSender } from './email.service.js';

export interface OutboxEnqueueInput {
  idempotencyKey: string;
  appointmentId: string;
  recipientEmail: string;
  eventType: AppointmentEmailEvent;
  subject: string;
  bodyText: string;
}

type PrismaTx = Pick<typeof prisma, 'emailNotificationOutbox'>;

const LEASE_DURATION_MS = 5 * 60 * 1000; // 5-minute lease for abandoned-job recovery

function isPrismaUniqueError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

export function calculateBackoffMs(attemptNumber: number): number {
  const safeAttempt = Math.max(1, attemptNumber);
  return 30_000 * 2 ** (safeAttempt - 1);
}

export async function enqueueAppointmentNotification(
  tx: PrismaTx,
  input: OutboxEnqueueInput,
): Promise<boolean> {
  try {
    await tx.emailNotificationOutbox.create({
      data: {
        idempotencyKey: input.idempotencyKey,
        appointmentId: input.appointmentId,
        recipientEmail: input.recipientEmail,
        eventType: input.eventType,
        subject: input.subject,
        bodyText: input.bodyText,
        status: 'PENDING',
        attemptCount: 0,
        maxAttempts: 5,
      },
    });
    return true;
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return false; // Duplicate notification prevented idempotently
    }
    throw err;
  }
}

export class OutboxProcessor {
  constructor(
    private readonly emailSender: EmailSender,
    private readonly db: typeof prisma = prisma,
  ) {}

  async processPending(limit = 20, now: Date = new Date()): Promise<{
    processed: number;
    sent: number;
    retried: number;
    failed: number;
    paused: boolean;
  }> {
    if (!this.emailSender.isConfigured()) {
      return { processed: 0, sent: 0, retried: 0, failed: 0, paused: true };
    }

    const items = await this.db.emailNotificationOutbox.findMany({
      where: {
        status: 'PENDING',
        nextAttemptAt: { lte: now },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
    });

    let sent = 0;
    let retried = 0;
    let failed = 0;
    let processed = 0;

    for (const item of items) {
      if (item.attemptCount >= item.maxAttempts) {
        await this.db.emailNotificationOutbox.update({
          where: { id: item.id },
          data: { status: 'FAILED' },
        });
        failed++;
        processed++;
        continue;
      }

      const nextAttemptCount = item.attemptCount + 1;
      const leaseUntil = new Date(now.getTime() + LEASE_DURATION_MS);

      // Atomic compare-and-set lease claim prevents two workers from sending the same job.
      // If a worker crashes mid-flight, another worker recovers the job after leaseUntil.
      const claimed = await this.db.emailNotificationOutbox.updateMany({
        where: {
          id: item.id,
          status: 'PENDING',
          attemptCount: item.attemptCount,
          nextAttemptAt: item.nextAttemptAt,
        },
        data: {
          attemptCount: nextAttemptCount,
          nextAttemptAt: leaseUntil,
          lastError: 'IN_FLIGHT_LEASE',
        },
      });

      if (claimed.count !== 1) {
        continue;
      }

      processed++;
      try {
        await this.emailSender.sendMail({
          to: item.recipientEmail,
          subject: item.subject,
          text: item.bodyText,
          html: renderBrandedEmailHtml({
            heading: item.subject,
            paragraphs: item.bodyText
              .split(/\n+/)
              .map((line) => line.trim())
              .filter(Boolean),
            footerNote:
              'This is an automated appointment notification from ilajsathi.com.',
          }),
          idempotencyKey: item.id,
        });

        await this.db.emailNotificationOutbox.update({
          where: { id: item.id },
          data: {
            status: 'SENT',
            sentAt: now,
            lastError: null,
          },
        });
        sent++;
      } catch (err) {
        const errorMsg = (err instanceof Error ? err.message : 'Email send failed').slice(0, 500);
        const exhausted = nextAttemptCount >= item.maxAttempts;

        await this.db.emailNotificationOutbox.update({
          where: { id: item.id },
          data: {
            status: exhausted ? 'FAILED' : 'PENDING',
            nextAttemptAt: exhausted
              ? now
              : new Date(now.getTime() + calculateBackoffMs(nextAttemptCount)),
            lastError: errorMsg,
          },
        });

        if (exhausted) {
          failed++;
        } else {
          retried++;
        }
      }
    }

    return {
      processed,
      sent,
      retried,
      failed,
      paused: false,
    };
  }
}
