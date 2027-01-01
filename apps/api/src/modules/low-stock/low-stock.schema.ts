import { z } from 'zod';
import { isoDateSchema } from '../../core/http/iso-date.schema.js';
import { pageQuerySchema } from '../../core/http/pagination.js';

export const lowStockAlertSchema = z.object({
  id: z.uuid(),
  product: z.object({ id: z.uuid(), name: z.string() }),
  stock: z.number().describe('The stock when the alert opened'),
  reorderLevel: z.number().describe('The reorder level when the alert opened'),
  createdAt: isoDateSchema,
  closedAt: isoDateSchema.nullable().describe('Null while the alert is open'),
});

export const lowStockQuerySchema = pageQuerySchema.extend({
  status: z.enum(['open', 'closed']).default('open'),
});
export type LowStockQuery = z.infer<typeof lowStockQuerySchema>;
