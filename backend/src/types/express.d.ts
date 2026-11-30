import type { UserRole } from '../generated/prisma/enums.js';

export interface AuthenticatedContext {
  userId: string;
  sessionId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

export {};
