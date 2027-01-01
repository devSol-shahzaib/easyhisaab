import { Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import { Product } from '../catalog/product.entity.js';
import { StockMovement } from '../stock/stock-movement.entity.js';
import { LowStockAlert } from './low-stock-alert.entity.js';
import type { LowStockQuery } from './low-stock.schema.js';

@Injectable()
export class LowStockService {
  constructor(
    @InjectTenantRepository(LowStockAlert)
    private readonly alerts: TenantRepository<LowStockAlert>,
    @InjectTenantRepository(Product)
    private readonly products: TenantRepository<Product>,
    @InjectTenantRepository(StockMovement)
    private readonly movements: TenantRepository<StockMovement>,
  ) {}

  list({ cursor, limit, status }: LowStockQuery) {
    return this.alerts.findPage(
      { cursor, limit },
      {
        where: { closedAt: status === 'open' ? IsNull() : Not(IsNull()) },
        relations: { product: true },
        // Deleted products still show by name.
        withDeleted: true,
        order: 'DESC',
      },
    );
  }

  /** Opens an alert for each of these products that is low, and closes it for each that is not. */
  async check(ids: string[]) {
    await this.alerts.transaction(async (within) => {
      const alerts = within(this.alerts);
      // Holding the products makes sales and other checks of them wait, so an old stock never decides.
      const products = await within(this.products).findAndLock(ids);
      const stocks = await within(this.movements).sumBy(
        'productId',
        'quantity',
        { productId: In(ids) },
      );
      // A product that never had stock did not run low. One that is missing here was deleted.
      const low = products.filter(
        (p) => (stocks.get(p.id) ?? Infinity) <= p.reorderLevel,
      );
      const open = await alerts.find({
        where: { productId: In(ids), closedAt: IsNull() },
      });

      for (const { id, reorderLevel } of low)
        if (!open.some((a) => a.productId === id))
          await alerts.insert({
            productId: id,
            stock: stocks.get(id),
            reorderLevel,
          });
      for (const alert of open)
        if (!low.some((p) => p.id === alert.productId))
          await alerts.update(alert.id, { closedAt: new Date() });
    });
  }

  /** The nightly check of the whole business. */
  async checkEverything() {
    const products = await this.products.find({ select: { id: true } });
    // Alerts of deleted products have to close too.
    const open = await this.alerts.find({ where: { closedAt: IsNull() } });
    const ids = [
      ...new Set([
        ...products.map((p) => p.id),
        ...open.map((a) => a.productId),
      ]),
    ];
    // In small steps, so that sales never wait long.
    for (let i = 0; i < ids.length; i += 100)
      await this.check(ids.slice(i, i + 100));
  }
}
