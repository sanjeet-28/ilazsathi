import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '../generated/prisma/enums.js';

export interface AccessTokenPayload {
  userId: string;
  sessionId: string;
  role: UserRole;
}

export interface JwtConfig {
  secret: string;
  issuer: string;
  audience: string;
  expiresIn: string;
}

const VALID_ROLES = new Set<string>(['PATIENT', 'DOCTOR', 'ADMIN']);

function getSecretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signAccessToken(
  payload: AccessTokenPayload,
  config: JwtConfig,
): Promise<string> {
  return new SignJWT({
    sid: payload.sessionId,
    role: payload.role,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(payload.userId)
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .setIssuedAt()
    .setExpirationTime(config.expiresIn)
    .sign(getSecretKey(config.secret));
}

export async function verifyAccessToken(
  token: string,
  config: Omit<JwtConfig, 'expiresIn'>,
): Promise<AccessTokenPayload> {
  const { payload } = await jwtVerify(token, getSecretKey(config.secret), {
    algorithms: ['HS256'],
    issuer: config.issuer,
    audience: config.audience,
  });

  if (
    typeof payload.sub !== 'string' ||
    typeof payload.sid !== 'string' ||
    typeof payload.role !== 'string' ||
    !VALID_ROLES.has(payload.role)
  ) {
    throw new Error('Invalid access token claims');
  }

  return {
    userId: payload.sub,
    sessionId: payload.sid,
    role: payload.role as UserRole,
  };
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('base64url');
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
