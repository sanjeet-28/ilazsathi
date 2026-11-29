import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';

const EXPECTED_DATABASE = 'ilazsathi_db';
const DEFAULT_CONNECTION_LIMIT = 10;

interface ParsedDbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

function parseDatabaseUrl(rawUrl: string | undefined): ParsedDbConfig {
  if (!rawUrl || !rawUrl.trim()) {
    throw new Error('DATABASE_URL is not configured in backend/.env.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL.');
  }

  if (parsed.protocol !== 'mysql:') {
    throw new Error('DATABASE_URL must use the mysql:// protocol.');
  }

  const database = parsed.pathname.replace(/^\//, '');
  if (database !== EXPECTED_DATABASE) {
    throw new Error(`DATABASE_URL must target the "${EXPECTED_DATABASE}" database.`);
  }

  const user = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);
  if (!user) {
    throw new Error('DATABASE_URL must include a database username.');
  }

  const port = parsed.port ? Number(parsed.port) : 3306;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('DATABASE_URL contains an invalid port.');
  }

  return {
    host: parsed.hostname || 'localhost',
    port,
    user,
    password,
    database,
  };
}

export function hasPlaceholderCredentials(rawUrl: string | undefined = process.env.DATABASE_URL): boolean {
  if (!rawUrl) return true;
  try {
    const parsed = new URL(rawUrl);
    const user = decodeURIComponent(parsed.username);
    const password = decodeURIComponent(parsed.password);
    return user === 'DB_USER' || password === 'DB_PASSWORD' || user === 'placeholder';
  } catch {
    return true;
  }
}

function createPrismaClient(): PrismaClient {
  const dbConfig = parseDatabaseUrl(process.env.DATABASE_URL);
  const adapter = new PrismaMariaDb({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
    connectionLimit: DEFAULT_CONNECTION_LIMIT,
    allowPublicKeyRetrieval: dbConfig.host === 'localhost' || dbConfig.host === '127.0.0.1',
  });

  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as typeof globalThis & {
  __ilajsathiPrisma?: PrismaClient;
};

export const prisma: PrismaClient = globalForPrisma.__ilajsathiPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__ilajsathiPrisma = prisma;
}
