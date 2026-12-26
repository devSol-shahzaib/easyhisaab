import { Injectable } from '@nestjs/common';
import { ILike } from 'typeorm';
import { isUniqueViolation } from '../../core/database/errors.js';
import { EntityNotFoundException } from '../../core/tenancy/tenancy.errors.js';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import {
  BarcodeTakenException,
  CategoryNotFoundException,
  SkuTakenException,
  WholeQuantityException,
} from './catalog.errors.js';
import { Category } from './category.entity.js';
import {
  Product,
  PRODUCT_BARCODE_UNIQUE,
  PRODUCT_SKU_UNIQUE,
  wholeUnits,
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
  ) {}

  list({ cursor, limit, search, ...filters }: ProductQuery) {
    // % and _ are wildcards in LIKE, but here they are what the user typed.
    const like = search && ILike(`%${search.replace(/[\\%_]/g, '\\$&')}%`);
    return this.products.findPageByName(
      { cursor, limit },
      like
        ? [
            { ...filters, name: like },
            { ...filters, sku: like },
          ]
        : filters,
    );
  }

  async get(id: string) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) throw new EntityNotFoundException('Product');
    return product;
  }

  async create(input: CreateProductInput) {
    await this.check(input, input);
    return this.products.insert(input).catch(codeTaken);
  }

  async update(id: string, input: UpdateProductInput) {
    await this.check(input, { ...(await this.get(id)), ...input });
    return this.products.update(id, input).catch(codeTaken);
  }

  remove(id: string) {
    return this.products.softDelete(id);
  }

  /** Rules that need more than one field or another table. `result` is the product as it will be saved. */
  private async check(
    { categoryId }: UpdateProductInput,
    result: Pick<Product, 'unit' | 'reorderLevel'>,
  ) {
    const whole = (wholeUnits as readonly string[]).includes(result.unit);
    if (whole && !Number.isInteger(result.reorderLevel))
      throw new WholeQuantityException();
    // The foreign key would accept a soft-deleted category.
    if (
      categoryId &&
      !(await this.categories.count({ where: { id: categoryId } }))
    )
      throw new CategoryNotFoundException();
  }
}

function codeTaken(e: unknown): never {
  if (isUniqueViolation(e, PRODUCT_SKU_UNIQUE)) throw new SkuTakenException();
  if (isUniqueViolation(e, PRODUCT_BARCODE_UNIQUE))
    throw new BarcodeTakenException();
  throw e;
}
