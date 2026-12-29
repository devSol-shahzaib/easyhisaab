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
    await this.categories.transaction(async (within) => {
      const categories = within(this.categories);
      // Saving a product holds its category too, so none can be added between the check and the delete.
      await categories.findAndLock([id]);
      if (await within(this.products).count({ where: { categoryId: id } }))
        throw new CategoryInUseException();
      await categories.softDelete(id);
    });
  }
}

function nameTaken(e: unknown): never {
  if (isUniqueViolation(e, CATEGORY_NAME_UNIQUE))
    throw new CategoryNameTakenException();
  throw e;
}
