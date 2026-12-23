import { z } from 'zod';

// Nobody can be made an owner: each business has exactly one, set at signup.
export const changeRoleSchema = z.object({
  role: z.enum(['manager', 'staff']),
});
export type ChangeRoleInput = z.infer<typeof changeRoleSchema>;
