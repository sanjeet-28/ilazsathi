import { createApp } from './app.js';
import { loadEnv } from './config/env.js';

function startServer(): void {
  const env = loadEnv();
  const app = createApp({
    frontendUrl: env.FRONTEND_URL,
    isProduction: env.NODE_ENV === 'production',
    trustProxy: env.TRUST_PROXY,
    jwt: {
      secret: env.JWT_ACCESS_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    },
    refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
  });

  const server = app.listen(env.PORT, () => {
    console.log(`ilajsathi-api listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(`Failed to start server on port ${env.PORT}:`, error.message);
    process.exit(1);
  });
}

startServer();
