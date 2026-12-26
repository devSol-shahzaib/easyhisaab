import { Injectable } from '@nestjs/common';
import { contains } from '../../core/database/contains.js';
import { isUniqueViolation } from '../../core/database/errors.js';
import { EntityNotFoundException } from '../../core/tenancy/tenancy.errors.js';
import { InjectTenantRepository } from '../../core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../../core/tenancy/tenant.repository.js';
import { Supplier, SUPPLIER_NAME_UNIQUE } from './supplier.entity.js';
import { SupplierNameTakenException } from './suppliers.errors.js';
import type {
  CreateSupplierInput,
  SupplierQuery,
  UpdateSupplierInput,
} from './suppliers.schema.js';

@Injectable()
export class SuppliersService {
  constructor(
    @InjectTenantRepository(Supplier)
    private readonly suppliers: TenantRepository<Supplier>,
  ) {}

  list({ search, ...page }: SupplierQuery) {
    return this.suppliers.findPageByName(
      page,
      search
        ? [{ name: contains(search) }, { phone: contains(search) }]
        : undefined,
    );
  }

  async get(id: string) {
    const supplier = await this.suppliers.findOne({ where: { id } });
    if (!supplier) throw new EntityNotFoundException('Supplier');
    return supplier;
  }

  create(input: CreateSupplierInput) {
    return this.suppliers.insert(input).catch(nameTaken);
  }

  update(id: string, input: UpdateSupplierInput) {
    return this.suppliers.update(id, input).catch(nameTaken);
  }

  remove(id: string) {
    return this.suppliers.softDelete(id);
  }
}

function nameTaken(e: unknown): never {
  if (isUniqueViolation(e, SUPPLIER_NAME_UNIQUE))
    throw new SupplierNameTakenException();
  throw e;
}
