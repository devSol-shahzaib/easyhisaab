import { QueryFailedError } from 'typeorm';

/** True for a Postgres unique violation, optionally on one named constraint. */
export function isUniqueViolation(e: unknown, constraint?: string) {
  if (!(e instanceof QueryFailedError)) return false;
  const err = e.driverError as { code?: string; constraint?: string };
  return err.code === '23505' && (!constraint || err.constraint === constraint);
}
