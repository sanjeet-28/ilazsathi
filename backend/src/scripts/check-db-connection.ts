import 'dotenv/config';
import { hasPlaceholderCredentials, prisma } from '../config/prisma.js';

interface ProbeRow {
  databaseName: string | null;
  probe: number | bigint;
}

async function checkDatabaseConnection(): Promise<void> {
  if (hasPlaceholderCredentials()) {
    console.error(
      'Database check skipped: backend/.env still contains placeholder credentials. Replace DB_USER and DB_PASSWORD locally before running npm run db:check.',
    );
    process.exitCode = 1;
    return;
  }

  try {
    await prisma.$connect();
    const rows = await prisma.$queryRaw<ProbeRow[]>`SELECT DATABASE() AS databaseName, 1 AS probe`;
    const row = rows[0];

    if (!row || row.databaseName !== 'ilazsathi_db' || Number(row.probe) !== 1) {
      throw new Error('Unexpected database probe result or target database mismatch.');
    }

    console.log(`MySQL connection succeeded: connected to "${row.databaseName}" (read-only probe OK).`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown connection error';
    console.error(`MySQL connection failed: ${message}`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void checkDatabaseConnection();
