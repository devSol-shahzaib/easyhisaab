import { Injectable } from '@nestjs/common';
import { InjectTenantRepository } from '../tenancy/tenancy.module.js';
import type { TenantRepository } from '../tenancy/tenant.repository.js';
import { AuditLog } from './audit-log.entity.js';
import type { AuditLogQuery } from './audit-logs.schema.js';

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectTenantRepository(AuditLog)
    private readonly logs: TenantRepository<AuditLog>,
  ) {}

  list(filters: AuditLogQuery) {
    return this.logs.find({
      // Passed whole: TypeORM throws on a filter that is present but undefined.
      where: filters,
      relations: { user: true },
      // Removed users still show by name.
      withDeleted: true,
      order: { id: 'DESC' },
      // shortcut: only the latest 50 can be read, until lists get cursor pagination.
      take: 50,
    });
  }
}
