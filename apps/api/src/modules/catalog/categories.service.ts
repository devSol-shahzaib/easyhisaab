import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../../core/database/errors.js';
import type { NamePageQuery } from '../../core/http/pagination.js';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import { CategoryNameTakenException } from './catalog.errors.js';
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from './categories.schema.js';
import { Category, CATEGORY_NAME_UNIQUE } from './category.entity.js';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectTenantRepository(Category)
    private readonly categories: TenantRepository<Category>,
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

  remove(id: string) {
    return this.categories.softDelete(id);
  }
}

function nameTaken(e: unknown): never {
  if (isUniqueViolation(e, CATEGORY_NAME_UNIQUE))
    throw new CategoryNameTakenException();
  throw e;
}
