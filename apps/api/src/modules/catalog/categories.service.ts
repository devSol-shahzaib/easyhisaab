import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../../core/database/errors.js';
import type { NamePageQuery } from '../../core/http/pagination.js';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import {
  CategoryInUseException,
  CategoryNameTakenException,
} from './catalog.errors.js';
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from './categories.schema.js';
import { Category, CATEGORY_NAME_UNIQUE } from './category.entity.js';
import { Product } from './product.entity.js';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectTenantRepository(Category)
    private readonly categories: TenantRepository<Category>,
    @InjectTenantRepository(Product)
    private readonly products: TenantRepository<Product>,
  ) {}

  list(page: NamePageQuery) {
    return this.categories.findPageByName(page);
  }

  create(input: CreateCategoryInput) {
    return this.categories.insert(input).catch(nameTaken);
  }

  update(id: string, input: UpdateCategoryInput) {
    return this.categories.update(id, input).catch(nameTaken);
  }

  async remove(id: string) {
    // shortcut: a product added at this very moment can keep the deleted category, lock the category when that matters.
    if (await this.products.count({ where: { categoryId: id } }))
      throw new CategoryInUseException();
    await this.categories.softDelete(id);
  }
}

function nameTaken(e: unknown): never {
  if (isUniqueViolation(e, CATEGORY_NAME_UNIQUE))
    throw new CategoryNameTakenException();
  throw e;
}
