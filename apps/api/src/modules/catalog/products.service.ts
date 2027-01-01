import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { contains } from '../../core/database/contains.js';
import { isUniqueViolation } from '../../core/database/errors.js';
import { Page } from '../../core/http/pagination.js';
import { EntityNotFoundException } from '../../core/tenancy/tenancy.errors.js';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import { LowStockQueue } from '../low-stock/low-stock.queue.js';
import { StockMovement } from '../stock/stock-movement.entity.js';
import {
  BarcodeTakenException,
  CategoryNotFoundException,
  ProductHasStockException,
  ProductUnitLockedException,
  SkuTakenException,
  WholeQuantityException,
} from './catalog.errors.js';
import { Category } from './category.entity.js';
import {
  fitsUnit,
  Product,
  PRODUCT_BARCODE_UNIQUE,
  PRODUCT_SKU_UNIQUE,
} from './product.entity.js';
import type {
  CreateProductInput,
  ProductQuery,
  UpdateProductInput,
} from './products.schema.js';

@Injectable()
export class ProductsService {
  constructor(
    @InjectTenantRepository(Product)
    private readonly products: TenantRepository<Product>,
    @InjectTenantRepository(Category)
    private readonly categories: TenantRepository<Category>,
    @InjectTenantRepository(StockMovement)
    private readonly movements: TenantRepository<StockMovement>,
    private readonly lowStock: LowStockQueue,
  ) {}

  async list({ cursor, limit, search, ...filters }: ProductQuery) {
    const { items, nextCursor } = await this.products.findPageByName(
      { cursor, limit },
      search
        ? [
            { ...filters, name: contains(search) },
            { ...filters, sku: contains(search) },
          ]
        : filters,
    );
    return new Page(await this.withStock(items), nextCursor);
  }

  async get(id: string) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) throw new EntityNotFoundException('Product');
    return (await this.withStock([product]))[0];
  }

  async create(input: CreateProductInput) {
    checkReorderLevel(input);
    const product = await this.products
      .transaction(async (within) => {
        await this.holdCategory(within(this.categories), input.categoryId);
        return within(this.products).insert(input);
      })
      .catch(codeTaken);
    return { ...product, stock: 0 };
  }

  async update(id: string, input: UpdateProductInput) {
    const product = await this.products
      .transaction(async (within) => {
        const products = within(this.products);
        const before = await this.hold(products, id);
        if (
          input.unit &&
          input.unit !== before.unit &&
          (await within(this.movements).count({ where: { productId: id } }))
        )
          throw new ProductUnitLockedException();
        checkReorderLevel({ ...before, ...input });
        await this.holdCategory(within(this.categories), input.categoryId);
        return products.update(id, input);
      })
      .catch(codeTaken);
    if (input.reorderLevel !== undefined) this.lowStock.check([id]);
    return (await this.withStock([product]))[0];
  }

  async remove(id: string) {
    await this.products.transaction(async (within) => {
      const products = within(this.products);
      await this.hold(products, id);
      const stock = await within(this.movements).sumBy(
        'productId',
        'quantity',
        { productId: id },
      );
      if (stock.get(id)) throw new ProductHasStockException();
      await products.softDelete(id);
    });
    this.lowStock.check([id]);
  }

  /** Recording a movement holds the product too, so its stock can't change until the transaction ends. */
  private async hold(products: TenantRepository<Product>, id: string) {
    const [product] = await products.findAndLock([id]);
    if (!product) throw new EntityNotFoundException('Product');
    return product;
  }

  /** The foreign key would accept a soft-deleted category. Holding it keeps it from being deleted meanwhile. */
  private async holdCategory(
    categories: TenantRepository<Category>,
    id?: string | null,
  ) {
    if (id && !(await categories.findAndLock([id])).length)
      throw new CategoryNotFoundException();
  }

  // shortcut: adds up the whole history on every read, keep a running total when products reach thousands of movements.
  private async withStock(products: Product[]) {
    const stock = await this.movements.sumBy('productId', 'quantity', {
      productId: In(products.map((p) => p.id)),
    });
    return products.map((p) => ({ ...p, stock: stock.get(p.id) ?? 0 }));
  }
}

function checkReorderLevel({
  reorderLevel,
  unit,
}: Pick<Product, 'reorderLevel' | 'unit'>) {
  if (!fitsUnit(reorderLevel, unit)) throw new WholeQuantityException();
}

function codeTaken(e: unknown): never {
  if (isUniqueViolation(e, PRODUCT_SKU_UNIQUE)) throw new SkuTakenException();
  if (isUniqueViolation(e, PRODUCT_BARCODE_UNIQUE))
    throw new BarcodeTakenException();
  throw e;
}
