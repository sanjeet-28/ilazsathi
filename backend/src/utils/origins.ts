const EXTRA_ALLOWED_ORIGINS = (process.env.CORS_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

/**
 * Validates whether an HTTP Origin header is permitted for CORS and CSRF origin checks.
 * In development (allowDevTunnelOrigins = true), allows localhost/127.0.0.1:5173
 * and HTTPS Cloudflare Quick Tunnel hostnames (*.trycloudflare.com).
 * In production, strictly enforces the configured frontend origin(s).
 */
export function isAllowedFrontendOrigin(
  origin: string,
  primaryFrontendUrl: string,
  allowDevTunnelOrigins = false,
): boolean {
  const normalizedPrimary = primaryFrontendUrl.replace(/\/+$/, '');
  const normalizedOrigin = origin.replace(/\/+$/, '');

  if (normalizedOrigin === normalizedPrimary) {
    return true;
  }

  if (EXTRA_ALLOWED_ORIGINS.includes(normalizedOrigin)) {
    return true;
  }

  if (!allowDevTunnelOrigins) {
    return false;
  }

  try {
    const parsed = new URL(normalizedOrigin);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      parsed.port === '5173'
    ) {
      return true;
    }

    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.trycloudflare.com') &&
      parsed.hostname.length > '.trycloudflare.com'.length
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}
