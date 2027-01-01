import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Holds the job queues.
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  // Signs access tokens. HS256 needs at least 32 bytes.
  JWT_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().positive().default(3000),
  // How many proxies sit in front of the api. Too high lets a client fake its IP address and dodge the rate limits.
  TRUST_PROXY: z.coerce.number().int().nonnegative().default(0),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

export type Env = z.infer<typeof envSchema>;

// Fail at startup with every problem listed, rather than at the first request that reads a bad value.
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
