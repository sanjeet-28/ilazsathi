import 'dotenv/config';
import { z } from 'zod';
import { createApp } from './app.js';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
});

function startServer(): void {
  const parsedEnv = envSchema.safeParse(process.env);
  if (!parsedEnv.success) {
    console.error('Invalid environment configuration:', parsedEnv.error.flatten().fieldErrors);
    process.exit(1);
  }

  const { PORT, NODE_ENV, FRONTEND_URL } = parsedEnv.data;
  const app = createApp({ frontendUrl: FRONTEND_URL });

  const server = app.listen(PORT, () => {
    console.log(`ilajsathi-api listening on http://localhost:${PORT} (${NODE_ENV})`);
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(`Failed to start server on port ${PORT}:`, error.message);
    process.exit(1);
  });
}

startServer();
