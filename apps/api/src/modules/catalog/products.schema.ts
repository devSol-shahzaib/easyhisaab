import { z } from 'zod';
import { namePageQuerySchema } from '../../core/http/pagination.js';
import { units } from './product.entity.js';

const priceSchema = z
  .int()
  .min(0)
  .describe('In the smallest unit of the currency: Rs 150 is 15000 paisa');

const fields = z.object({
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().min(1).max(64),
  barcode: z.string().trim().min(1).max(64).nullable(),
  unit: z.enum(units),
  costPrice: priceSchema,
  salePrice: priceSchema,
  reorderLevel: z
    .number()
    .min(0)
    .max(99_999_999_999)
    .multipleOf(0.001)
    .describe('Whole numbers only for piece, box and pack'),
  categoryId: z.uuid().nullable(),
});

export const createProductSchema = fields.extend({
  id: z
    .uuid()
    .optional()
    .describe('Send your own id for a product created offline'),
  barcode: fields.shape.barcode.default(null),
  reorderLevel: fields.shape.reorderLevel.default(0),
  categoryId: fields.shape.categoryId.default(null),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = fields
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field');
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productSchema = fields.extend({
  id: z.uuid(),
  costPrice: priceSchema.optional().describe('Left out for staff'),
  stock: z.number().describe('How much there is now, in `unit`'),
});
/** What staff get: the cost price shows the profit on each product. */
export const staffProductSchema = productSchema.omit({ costPrice: true });

export const productQuerySchema = namePageQuerySchema.extend({
  search: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Part of the name or SKU'),
  barcode: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe('The exact barcode, as a scanner reads it'),
  categoryId: z.uuid().optional(),
});
export type ProductQuery = z.infer<typeof productQuerySchema>;
