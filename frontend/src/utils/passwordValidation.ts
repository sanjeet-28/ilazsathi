export const PASSWORD_MIN_LENGTH = 5;
export const PASSWORD_MIN_LENGTH_MESSAGE = 'Password must contain at least 5 characters.';

export function hasMinPasswordLength(password: string): boolean {
  return Array.from(password).length >= PASSWORD_MIN_LENGTH;
}
