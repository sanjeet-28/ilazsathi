export function sanitizeDigits(raw: string, maxLength?: number): string {
  const digitsOnly = raw.replace(/\D/g, '');
  if (typeof maxLength === 'number' && maxLength > 0) {
    return digitsOnly.slice(0, maxLength);
  }
  return digitsOnly;
}
