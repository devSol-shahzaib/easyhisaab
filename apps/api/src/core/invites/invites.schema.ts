import { z } from 'zod';
import { emailSchema } from '../auth/auth.schema.js';
import { signupSchema } from '../tenants/signup.schema.js';

export const createInviteSchema = z.object({
  email: emailSchema,
  role: z.enum(['manager', 'staff']),
});
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export const inviteSchema = createInviteSchema.extend({
  id: z.uuid(),
  email: z.email(),
  expiresAt: z
    .date()
    .transform((d) => d.toISOString())
    .pipe(z.iso.datetime()),
});

export const createdInviteSchema = inviteSchema.extend({
  token: z
    .string()
    .describe('Shown only once. Share it with the person you invited'),
});

// The new account follows the same name and password rules as signup.
export const acceptInviteSchema = signupSchema
  .pick({ name: true, password: true })
  .extend({ token: z.string().min(1).max(128) });
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
