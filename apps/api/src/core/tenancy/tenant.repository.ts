import { HttpStatus } from '@nestjs/common';
import {
  type DeepPartial,
  type FindManyOptions,
  type FindOneOptions,
  type FindOptionsWhere,
  IsNull,
  type Repository,
} from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';
import { isUniqueViolation } from '../database/errors.js';
import { AppException } from '../http/app-exception.js';
import { RequestContext } from './request-context.js';
import type { TenantScopedEntity } from './tenant-scoped.entity.js';

type Where<T> = FindOptionsWhere<T> | FindOptionsWhere<T>[] | undefined;
type Patch<T> = Omit<QueryDeepPartialEntity<T>, 'id' | 'tenantId'>;

/**
 * The only way feature modules reach tenant-scoped tables. Every read and write
 * is limited to the tenant in RequestContext, which throws when there is none.
 *
 * There is deliberately no save(): TypeORM's save() looks a row up by id alone,
 * so a client sending another tenant's id would overwrite that row.
 */
export class TenantRepository<T extends TenantScopedEntity> {
  constructor(private readonly repo: Repository<T>) {}

  async find(options: FindManyOptions<T> = {}) {
    return this.repo.find({ ...options, where: this.scoped(options.where) });
  }

  async findOne(options: FindOneOptions<T>) {
    return this.repo.findOne({ ...options, where: this.scoped(options.where) });
  }

  async count(options: FindManyOptions<T> = {}) {
    return this.repo.count({ ...options, where: this.scoped(options.where) });
  }

  /** Inserts a row for the current tenant. A tenantId in `data` is ignored. */
  async insert(data: DeepPartial<T>): Promise<T> {
    const entity = this.repo.create({
      ...data,
      tenantId: RequestContext.tenantId,
    } as DeepPartial<T>);
    // insert() never updates: an id that already exists fails on the primary key.
    try {
      await this.repo.insert(entity as QueryDeepPartialEntity<T>);
    } catch (e) {
      // Also covers a client-sent id that already exists, e.g. an offline record sent twice.
      if (isUniqueViolation(e)) {
        throw new AppException(
          'ALREADY_EXISTS',
          `${this.repo.metadata.name} already exists`,
          HttpStatus.CONFLICT,
        );
      }
      throw e;
    }
    return entity;
  }

  /** Updates the current tenant's row and returns it; NOT_FOUND for any other row. */
  async update(id: string, patch: Patch<T>): Promise<T> {
    // The type already forbids these; strip them at runtime too, since patches often come from request bodies.
    const changes = { ...patch } as Record<string, unknown>;
    delete changes.id;
    delete changes.tenantId;
    const result = await this.repo.update(
      this.ownRow(id),
      changes as QueryDeepPartialEntity<T>,
    );
    if (!result.affected) throw this.notFound();
    return (await this.findOne({ where: { id } as FindOptionsWhere<T> }))!;
  }

  /** Soft-deletes the current tenant's row; NOT_FOUND for any other row. */
  async softDelete(id: string): Promise<void> {
    const result = await this.repo.softDelete(this.ownRow(id));
    if (!result.affected) throw this.notFound();
  }

  private scoped(where: Where<T>): Where<T> {
    const tenant = { tenantId: RequestContext.tenantId } as FindOptionsWhere<T>;
    // Spread last so a tenantId in the caller's where can't override it.
    return Array.isArray(where)
      ? where.map((w) => ({ ...w, ...tenant }))
      : { ...where, ...tenant };
  }

  // update() and softDelete() don't skip soft-deleted rows on their own.
  private ownRow(id: string) {
    return {
      id,
      tenantId: RequestContext.tenantId,
      deletedAt: IsNull(),
    } as FindOptionsWhere<T>;
  }

  private notFound() {
    return new AppException(
      'NOT_FOUND',
      `${this.repo.metadata.name} not found`,
      HttpStatus.NOT_FOUND,
    );
  }
}
