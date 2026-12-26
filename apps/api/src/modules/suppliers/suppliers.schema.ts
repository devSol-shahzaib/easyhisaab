import { z } from 'zod';
import { emailSchema } from '../../core/auth/auth.schema.js';
import { namePageQuerySchema } from '../../core/http/pagination.js';

const fields = z.object({
  name: z.string().trim().min(1).max(200),
  phone: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[\d\s+()-]+$/, 'Only digits, spaces, +, - and brackets')
    .nullable(),
  email: emailSchema.nullable(),
  address: z.string().trim().min(1).max(500).nullable(),
  notes: z.string().trim().min(1).max(1000).nullable(),
});

export const createSupplierSchema = fields.extend({
  id: z
    .uuid()
    .optional()
    .describe('Send your own id for a supplier created offline'),
  phone: fields.shape.phone.default(null),
  email: fields.shape.email.default(null),
  address: fields.shape.address.default(null),
  notes: fields.shape.notes.default(null),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = fields
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field');
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export const supplierSchema = fields.extend({ id: z.uuid() });

export const supplierQuerySchema = namePageQuerySchema.extend({
  search: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Part of the name or phone number'),
});
export type SupplierQuery = z.infer<typeof supplierQuerySchema>;
