import { QueryFailedError } from 'typeorm';

/** True for a Postgres unique violation, or an error caused by one, optionally on one named constraint. */
export function isUniqueViolation(e: unknown, constraint?: string) {
  const failed = e instanceof QueryFailedError ? e : (e as Error).cause;
  if (!(failed instanceof QueryFailedError)) return false;
  const err = failed.driverError as { code?: string; constraint?: string };
  return err.code === '23505' && (!constraint || err.constraint === constraint);
}
