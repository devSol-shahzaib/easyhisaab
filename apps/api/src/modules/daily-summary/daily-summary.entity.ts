import { Column, Entity, Index } from 'typeorm';
import { numberTransformer } from '../../core/database/number.transformer.js';
import { TenantScopedEntity } from '../../core/tenancy/tenant-scoped.entity.js';

/** What one business did on one day, and what it had in stock at the end of it. */
@Entity('daily_summaries')
@Index(['tenantId', 'id'])
// A job that runs twice can't add a second row for the same day.
@Index(['tenantId', 'day'], { unique: true })
export class DailySummary extends TenantScopedEntity {
  /** Such as `2026-12-31`, midnight to midnight in Pakistan. */
  @Column('date')
  day: string;

  @Column('integer')
  salesCount: number;

  @Column('bigint', { transformer: numberTransformer })
  salesValue: number;

  @Column('bigint', { transformer: numberTransformer })
  purchasesValue: number;

  @Column('bigint', { transformer: numberTransformer })
  stockValue: number;

  @Column('integer')
  lowStockProducts: number;
}
