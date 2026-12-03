export function getPrismaErrorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

export function isPrismaUniqueError(err: unknown): boolean {
  return getPrismaErrorCode(err) === 'P2002';
}

export function isPrismaMissingSchemaError(err: unknown): boolean {
  const code = getPrismaErrorCode(err);
  if (code === 'P2021' || code === 'P2022') {
    return true;
  }
  if (err instanceof Error) {
    const msg = err.message;
    return (
      msg.includes('Unknown column') ||
      msg.includes("doesn't exist") ||
      msg.includes('does not exist in the current database')
    );
  }
  return false;
}
