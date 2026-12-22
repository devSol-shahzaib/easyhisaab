import { z } from 'zod';
import {
  emailSchema,
  loginResultSchema,
  tenantSchema,
} from '../auth/auth.schema.js';

// ISO 4217 codes from the runtime, so the list stays current without a dependency.
const currencies = Intl.supportedValuesOf('currency') as [string, ...string[]];

export const signupSchema = z.object({
  businessName: z.string().trim().min(1).max(100),
  // Fixed at signup: all of the tenant's money is stored in this currency's smallest unit.
  currency: z.enum(currencies).default('PKR'),
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  // The upper bound stops very long passwords from tying up the server in scrypt.
  password: z.string().min(8).max(128),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const signupResultSchema = loginResultSchema.extend({
  tenant: tenantSchema,
});
export type SignupResult = z.infer<typeof signupResultSchema>;
