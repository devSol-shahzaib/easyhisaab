import { randomUUID } from 'node:crypto';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import type { User } from '../../core/users/user.entity.js';
import { WholeQuantityException } from '../catalog/catalog.errors.js';
import { fitsUnit, Product } from '../catalog/product.entity.js';
import { LowStockQueue } from '../low-stock/low-stock.queue.js';
import { Supplier } from '../suppliers/supplier.entity.js';
import { StockMovement } from './stock-movement.entity.js';
import {
  ProductNotFoundException,
  StockInsufficientException,
  SupplierNotFoundException,
} from './stock.errors.js';
import { StockPolicy } from './stock.policy.js';
import type { MovementQuery, RecordMovementsInput } from './stock.schema.js';

const withNames = {
  relations: { product: true, supplier: true, user: true },
  // Deleted products, suppliers and users still show by name.
  withDeleted: true,
};

@Injectable()
export class StockService {
  constructor(
    @InjectTenantRepository(StockMovement)
    private readonly movements: TenantRepository<StockMovement>,
    @InjectTenantRepository(Product)
    private readonly products: TenantRepository<Product>,
    @InjectTenantRepository(Supplier)
    private readonly suppliers: TenantRepository<Supplier>,
    private readonly authorization: AuthorizationService,
    private readonly lowStock: LowStockQueue,
  ) {}

  list({ cursor, limit, ...filters }: MovementQuery) {
    return this.movements.findPage(
      { cursor, limit },
      { ...withNames, where: filters, order: 'DESC' },
    );
  }

  /** Records every line or none of them. */
  async record(user: User, input: RecordMovementsInput) {
    await this.authorization.authorize(StockPolicy, 'record', user, input.type);
    const supplierId = 'supplierId' in input ? input.supplierId : null;
    if (
      supplierId &&
      !(await this.suppliers.count({ where: { id: supplierId } }))
    )
      throw new SupplierNotFoundException();

    const goesOut = input.type === 'sale' || input.type === 'supplier_return';
    const lines = input.lines.map((line) => ({
      ...line,
      quantity: goesOut ? -line.quantity : line.quantity,
    }));
    const batchId = randomUUID();

    await this.movements.transaction(async (within) => {
      const movements = within(this.movements);
      // Holding the products makes other movements of them wait, so the stock can't change after it is checked.
      const locked = await within(this.products).findAndLock(
        lines.map((l) => l.productId),
      );
      const products = new Map(locked.map((p) => [p.id, p]));
      const missing = lines.filter((l) => !products.has(l.productId));
      if (missing.length)
        throw new ProductNotFoundException(missing.map((l) => l.productId));
      if (
        lines.some(
          (l) => !fitsUnit(l.quantity, products.get(l.productId)!.unit),
        )
      )
        throw new WholeQuantityException();
      await this.checkStock(movements, lines, products);

      // One at a time: they share the transaction's single connection.
      for (const line of lines)
        await movements.insert({
          ...line,
          batchId,
          type: input.type,
          unitPrice:
            input.type === 'sale'
              ? products.get(line.productId)!.salePrice
              : 'unitPrice' in line
                ? line.unitPrice
                : null,
          supplierId,
          note: input.note,
          userId: user.id,
        });
    });
    this.lowStock.check(lines.map((l) => l.productId));
    return this.movements.find({
      ...withNames,
      where: { batchId },
      order: { id: 'ASC' },
    });
  }

  /** Stock can never go below zero. */
  private async checkStock(
    movements: TenantRepository<StockMovement>,
    lines: { productId: string; quantity: number }[],
    products: Map<string, Product>,
  ) {
    const out = lines.filter((l) => l.quantity < 0);
    if (!out.length) return;
    const stock = await movements.sumBy('productId', 'quantity', {
      productId: In(out.map((l) => l.productId)),
    });
    const shortages = out
      .map(({ productId, quantity }) => ({
        productId,
        name: products.get(productId)!.name,
        available: stock.get(productId) ?? 0,
        requested: -quantity,
      }))
      .filter((l) => l.requested > l.available);
    if (shortages.length) throw new StockInsufficientException(shortages);
  }
}
