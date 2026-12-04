import 'dotenv/config';
import { prisma } from '../config/prisma.js';
import { createEmailServiceFromEnv } from '../services/email.service.js';
import { OutboxProcessor } from '../services/outbox.service.js';

const POLL_INTERVAL_MS = 15_000;

async function runEmailWorker(): Promise<void> {
  const emailService = createEmailServiceFromEnv();
  const processor = new OutboxProcessor(emailService, prisma);

  let stopping = false;
  let inFlight: Promise<void> | null = null;
  let timer: NodeJS.Timeout | null = null;

  async function tick(): Promise<void> {
    if (stopping) return;
    if (!emailService.isConfigured()) {
      console.log('Email worker paused: Resend API credentials are not configured in backend/.env.');
      return;
    }

    const summary = await processor.processPending(20);
    if (summary.processed > 0) {
      console.log(
        `Email worker batch: processed=${summary.processed}, sent=${summary.sent}, retried=${summary.retried}, failed=${summary.failed}`,
      );
    }
  }

  async function shutdown(signal: string): Promise<void> {
    if (stopping) return;
    stopping = true;
    console.log(`Email worker received ${signal}; shutting down gracefully...`);
    if (timer) clearInterval(timer);
    if (inFlight) {
      await inFlight;
    }
    await prisma.$disconnect();
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  inFlight = tick().finally(() => {
    inFlight = null;
  });
  await inFlight;

  timer = setInterval(() => {
    if (stopping || inFlight) return;
    inFlight = tick()
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Worker error';
        console.error(`Email worker error: ${message}`);
      })
      .finally(() => {
        inFlight = null;
      });
  }, POLL_INTERVAL_MS);
}

void runEmailWorker();
