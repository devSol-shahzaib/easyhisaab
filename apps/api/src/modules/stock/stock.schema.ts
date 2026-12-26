import { z } from 'zod';
import { isoDateSchema } from '../../core/http/iso-date.schema.js';
import { pageQuerySchema } from '../../core/http/pagination.js';
import { movementTypes } from './stock-movement.entity.js';

const MAX_QUANTITY = 99_999_999_999;
const quantitySchema = z.number().max(MAX_QUANTITY).multipleOf(0.001);
const noteSchema = z.string().trim().min(1).max(500);

// Strict, so a field that does not belong to the type, such as a price on a sale, is refused instead of lost.
const lineSchema = z.strictObject({
  productId: z.uuid(),
  quantity: quantitySchema.positive(),
});

const linesOf = <T extends z.ZodType<{ productId: string }>>(line: T) =>
  z
    .array(line)
    .min(1)
    .max(100)
    .refine(
      (lines) => new Set(lines.map((l) => l.productId)).size === lines.length,
      'Each product can appear only once',
    );

const saleSchema = z.strictObject({
  type: z.enum(['sale', 'customer_return']),
  note: noteSchema.nullable().default(null),
  lines: linesOf(lineSchema),
});
const purchaseSchema = z.strictObject({
  type: z.literal('purchase'),
  supplierId: z.uuid().nullable().default(null),
  note: noteSchema.nullable().default(null),
  lines: linesOf(
    lineSchema.extend({
      unitPrice: z
        .int()
        .min(0)
        .describe('What one unit cost, in the smallest unit of the currency'),
    }),
  ),
});
const supplierReturnSchema = z.strictObject({
  type: z.literal('supplier_return'),
  supplierId: z.uuid().nullable().default(null),
  note: noteSchema.nullable().default(null),
  lines: linesOf(lineSchema),
});
const adjustmentSchema = z.strictObject({
  type: z.literal('adjustment'),
  note: noteSchema.describe('Why the stock changes'),
  lines: linesOf(
    lineSchema.extend({
      quantity: quantitySchema
        .min(-MAX_QUANTITY)
        .refine((quantity) => quantity !== 0, 'Must not be 0')
        .describe('Below zero takes stock out'),
    }),
  ),
});

export const recordMovementsSchema = z.discriminatedUnion('type', [
  purchaseSchema,
  saleSchema,
  supplierReturnSchema,
  adjustmentSchema,
]);
export type RecordMovementsInput = z.infer<typeof recordMovementsSchema>;

const namedSchema = z.object({ id: z.uuid(), name: z.string() });

export const movementSchema = z.object({
  id: z.uuid(),
  batchId: z.uuid().describe('The same for everything recorded together'),
  type: z.enum(movementTypes),
  product: namedSchema,
  quantity: z.number().describe('Below zero when stock went out'),
  unitPrice: z
    .int()
    .nullable()
    .describe('What one unit cost in a purchase, or sold for in a sale'),
  supplier: namedSchema.nullable(),
  note: z.string().nullable(),
  user: namedSchema
    .nullable()
    .describe('Null when a background job recorded it'),
  createdAt: isoDateSchema,
});

export const movementQuerySchema = pageQuerySchema.extend({
  productId: z.uuid().optional(),
  supplierId: z.uuid().optional(),
  type: z.enum(movementTypes).optional(),
});
export type MovementQuery = z.infer<typeof movementQuerySchema>;
