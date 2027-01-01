import { Injectable } from '@nestjs/common';
import type { PageQuery } from '../../core/http/pagination.js';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import { Product } from '../catalog/product.entity.js';
import { StockMovement } from '../stock/stock-movement.entity.js';
import { DailySummary } from './daily-summary.entity.js';
import { dayBounds } from './day.js';

@Injectable()
export class DailySummaryService {
  constructor(
    @InjectTenantRepository(DailySummary)
    private readonly summaries: TenantRepository<DailySummary>,
    @InjectTenantRepository(Product)
    private readonly products: TenantRepository<Product>,
    @InjectTenantRepository(StockMovement)
    private readonly movements: TenantRepository<StockMovement>,
  ) {}

  list(page: PageQuery) {
    return this.summaries.findPage(page, { order: 'DESC' });
  }

  /** Saves the summary of a day that is over. Does nothing when there is one already. */
  async summarize(day: string) {
    if (await this.summaries.count({ where: { day } })) return;
    const { start, end } = dayBounds(day);

    const traded = await this.movements
      .createQuery('m')
      // The lines of one sale share a batch.
      .select(
        `COUNT(DISTINCT m.batch_id) FILTER (WHERE m.type = 'sale')`,
        'salesCount',
      )
      .addSelect(
        `ROUND(SUM(-m.quantity * m.unit_price) FILTER (WHERE m.type = 'sale'))`,
        'salesValue',
      )
      .addSelect(
        `ROUND(SUM(m.quantity * m.unit_price) FILTER (WHERE m.type = 'purchase'))`,
        'purchasesValue',
      )
      .where('m.created_at >= :start AND m.created_at < :end', { start, end })
      .getRawOne<Record<string, string | null>>();

    // Movements made since midnight are left out, so a late job still sees the stock of that evening.
    const stocks = this.movements
      .createQuery('m')
      .select('m.product_id', 'product_id')
      .addSelect('SUM(m.quantity)', 'stock')
      .where('m.created_at < :end', { end })
      .groupBy('m.product_id');
    const stocked = await this.products
      .createQuery('p')
      // Leaves out products that never had stock, which don't count as low.
      .innerJoin(`(${stocks.getQuery()})`, 's', 's.product_id = p.id')
      .setParameters(stocks.getParameters())
      .select('ROUND(SUM(s.stock * p.cost_price))', 'stockValue')
      .addSelect(
        'COUNT(*) FILTER (WHERE s.stock <= p.reorder_level)',
        'lowStockProducts',
      )
      .getRawOne<Record<string, string | null>>();

    // Postgres sends these as strings, and a sum of nothing as null.
    await this.summaries.insert({
      day,
      salesCount: Number(traded?.salesCount),
      salesValue: Number(traded?.salesValue),
      purchasesValue: Number(traded?.purchasesValue),
      stockValue: Number(stocked?.stockValue),
      lowStockProducts: Number(stocked?.lowStockProducts),
    });
  }
}
