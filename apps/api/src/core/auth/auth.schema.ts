import { z } from 'zod';
import { roles } from '../users/user.entity.js';

// Normalize first, then check the format: z.email() alone rejects surrounding spaces.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());

// Response schemas also pick the public fields: parsing an entity drops everything not listed here.
export const userSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: z.enum(roles),
});

export const tenantSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  currency: z.string(),
});

export const loginSchema = z.object({
  email: emailSchema,
  // The upper bound stops very long passwords from tying up the server in scrypt.
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const loginResultSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().describe('Seconds until the access token expires'),
  user: userSchema,
});
export type LoginResult = z.infer<typeof loginResultSchema>;

export const refreshResultSchema = loginResultSchema.omit({ user: true });

/** What services return: the controller moves the refresh token to the cookie and sends the rest. */
export type WithRefreshToken<T> = T & { refreshToken: string };

export const meSchema = z.object({ user: userSchema, tenant: tenantSchema });
export type Me = z.infer<typeof meSchema>;
