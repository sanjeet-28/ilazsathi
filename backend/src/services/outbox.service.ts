import { prisma } from '../config/prisma.js';
import type { AppointmentEmailEvent } from '../generated/prisma/enums.js';
import type { EmailSender } from './email.service.js';

export interface OutboxEnqueueInput {
  idempotencyKey: string;
  appointmentId: string;
  recipientEmail: string;
  eventType: AppointmentEmailEvent;
  subject: string;
  bodyText: string;
}

type PrismaTx = Pick<typeof prisma, 'emailNotificationOutbox'>;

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
  }> {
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

    for (const item of items) {
      if (item.attemptCount >= item.maxAttempts) {
        await this.db.emailNotificationOutbox.update({
          where: { id: item.id },
          data: { status: 'FAILED' },
        });
        failed++;
        continue;
      }

      const nextAttemptCount = item.attemptCount + 1;
      try {
        await this.emailSender.sendMail({
          to: item.recipientEmail,
          subject: item.subject,
          text: item.bodyText,
        });

        await this.db.emailNotificationOutbox.update({
          where: { id: item.id },
          data: {
            status: 'SENT',
            attemptCount: nextAttemptCount,
            sentAt: now,
            lastError: null,
          },
        });
        sent++;
      } catch (err) {
        const errorMsg = (err instanceof Error ? err.message : 'SMTP send failed').slice(0, 500);
        const exhausted = nextAttemptCount >= item.maxAttempts;

        await this.db.emailNotificationOutbox.update({
          where: { id: item.id },
          data: {
            status: exhausted ? 'FAILED' : 'PENDING',
            attemptCount: nextAttemptCount,
            nextAttemptAt: exhausted
              ? item.nextAttemptAt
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
      processed: items.length,
      sent,
      retried,
      failed,
    };
  }
}
