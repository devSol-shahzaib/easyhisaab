import { z } from 'zod';

const moneySchema = z.int();

export const dailySummarySchema = z.object({
  id: z.uuid(),
  day: z.iso.date().describe('Midnight to midnight in Pakistan'),
  salesCount: z
    .int()
    .describe('Sales recorded. One with several products counts once'),
  salesValue: moneySchema.describe(
    'In the smallest unit of the currency. Returns are not taken off',
  ),
  purchasesValue: moneySchema.describe(
    'In the smallest unit of the currency. Returns are not taken off',
  ),
  stockValue: moneySchema.describe(
    'All stock at the end of the day, at cost price',
  ),
  lowStockProducts: z
    .int()
    .describe('Products at or below their reorder level, sold out included'),
});
