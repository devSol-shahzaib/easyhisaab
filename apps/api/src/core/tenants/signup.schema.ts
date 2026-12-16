import { z } from 'zod';
import { roles } from '../users/user.entity.js';

export const signupSchema = z.object({
  businessName: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(100),
  // Normalize first, then check the format: z.email() alone rejects surrounding spaces.
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  // The upper bound stops very long passwords from tying up the server in scrypt.
  password: z.string().min(8).max(128),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const signupResultSchema = z.object({
  tenant: z.object({ id: z.uuid(), name: z.string(), currency: z.string() }),
  user: z.object({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
    role: z.enum(roles),
  }),
});
export type SignupResult = z.infer<typeof signupResultSchema>;
