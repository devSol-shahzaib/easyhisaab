import { z } from 'zod';

/** A Date in the code, an ISO string in the response and in Swagger. */
export const isoDateSchema = z
  .date()
  .transform((d) => d.toISOString())
  .pipe(z.iso.datetime());
