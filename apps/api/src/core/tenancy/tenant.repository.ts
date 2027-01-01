import {
  And,
  type DeepPartial,
  type EntityManager,
  Equal,
  type FindManyOptions,
  type FindOneOptions,
  type FindOperator,
  type FindOptionsOrder,
  type FindOptionsWhere,
  In,
  IsNull,
  LessThan,
  MoreThan,
  type ObjectLiteral,
  type Repository,
  type SelectQueryBuilder,
} from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';
import { recordChange } from '../audit/record-change.js';
import { isUniqueViolation } from '../database/errors.js';
import {
  encodeNameCursor,
  type NamePageQuery,
  Page,
  type PageQuery,
} from '../http/pagination.js';
import { RequestContext } from './request-context.js';
import {
  EntityExistsException,
  EntityNotFoundException,
} from './tenancy.errors.js';
import type { TenantScopedEntity } from './tenant-scoped.entity.js';

type Where<T> = FindOptionsWhere<T> | FindOptionsWhere<T>[] | undefined;
type NameWhere<T> = Omit<FindOptionsWhere<T>, 'name' | 'id'> & {
  name?: FindOperator<string>;
};
type NameCursor = NonNullable<NamePageQuery['cursor']>;

// Not pessimistic_write: audit entries point at users, so two users
// changing each other at the same time would deadlock.
const ROW_LOCK = { mode: 'for_no_key_update' } as const;

type Patch<T> = Omit<QueryDeepPartialEntity<T>, 'id' | 'tenantId'>;

/**
 * The only way feature modules reach tenant-scoped tables. Every read and write
 * is limited to the tenant in RequestContext, which throws when there is none.
 * Every write also adds an audit log entry in the same transaction.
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

  /** One page in id order, which is creation order. The cursor is the last id of the page before. */
  async findPage(
    { cursor, limit }: PageQuery,
    {
      where,
      order,
      ...options
    }: Omit<FindManyOptions<T>, 'where' | 'order' | 'skip' | 'take'> & {
      where?: FindOptionsWhere<T>;
      order: 'ASC' | 'DESC';
    },
  ): Promise<Page<T>> {
    const after = order === 'ASC' ? MoreThan(cursor) : LessThan(cursor);
    const rows = await this.find({
      ...options,
      where: { ...where, ...(cursor && { id: after }) } as FindOptionsWhere<T>,
      order: { id: order } as FindOptionsOrder<T>,
      // One extra row tells whether there is a next page.
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    return new Page(items, rows.length > limit ? items.at(-1)!.id : null);
  }

  /** One page sorted by name. The id decides between rows with the same name. */
  async findPageByName(
    this: TenantRepository<T & { name: string }>,
    { cursor, limit }: NamePageQuery,
    // A list means "or". The cursor puts its own condition on id, so `where` can't use it.
    where: NameWhere<T> | NameWhere<T>[] = {} as NameWhere<T>,
  ): Promise<Page<T>> {
    const after = ({ name, ...rest }: NameWhere<T>, last: NameCursor) => {
      const both = (op: FindOperator<string>) => (name ? And(name, op) : op);
      return [
        { ...rest, name: both(MoreThan(last.name)) },
        { ...rest, name: both(Equal(last.name)), id: MoreThan(last.id) },
      ];
    };
    const rows = await this.find({
      where: (cursor
        ? [where].flat().flatMap((w) => after(w as NameWhere<T>, cursor))
        : where) as FindOptionsWhere<T & { name: string }>,
      order: { name: 'ASC', id: 'ASC' } as FindOptionsOrder<
        T & { name: string }
      >,
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    return new Page(
      items,
      rows.length > limit ? encodeNameCursor(items.at(-1)!) : null,
    );
  }

  async count(options: FindManyOptions<T> = {}) {
    return this.repo.count({ ...options, where: this.scoped(options.where) });
  }

  /** Adds up `column` for each value of `by`. A value without rows is missing from the map. */
  async sumBy(
    by: keyof T & string,
    column: keyof T & string,
    where: FindOptionsWhere<T>,
  ): Promise<Map<string, number>> {
    const rows = await this.repo
      .createQueryBuilder('t')
      .select(`t.${by}`, 'key')
      .addSelect(`SUM(t.${column})`, 'sum')
      .where(this.scoped(where) as FindOptionsWhere<T>)
      .groupBy(`t.${by}`)
      .getRawMany<{ key: string; sum: string }>();
    return new Map(rows.map(({ key, sum }) => [key, Number(sum)]));
  }

  /**
   * For totals that find() can't express. It reads from a subquery that holds only the
   * tenant's rows that are not deleted, so no later where() can drop that filter.
   * Columns go by their database names, such as `m.unit_price`. Select them one by
   * one, since hidden columns are there too. Join another table through its own createQuery().
   */
  createQuery(alias: string): SelectQueryBuilder<ObjectLiteral> {
    return this.repo.manager.createQueryBuilder().from(
      (rows) =>
        rows
          .select('t.*')
          .from(this.repo.target, 't')
          .where('t.tenant_id = :tenantId', {
            tenantId: RequestContext.tenantId,
          }),
      alias,
    );
  }

  /**
   * Runs several steps in one transaction: all are saved or none. Wrap every
   * repository used inside with `within`, or its queries run outside of it.
   */
  async transaction<R>(
    work: (
      within: <E extends TenantScopedEntity>(
        repository: TenantRepository<E>,
      ) => TenantRepository<E>,
    ) => Promise<R>,
  ): Promise<R> {
    return this.repo.manager.transaction((em) =>
      work((repository) => new TenantRepository(repository.in(em))),
    );
  }

  /** Reads these rows and holds them until the transaction ends. Missing ones are left out. */
  async findAndLock(ids: string[]): Promise<T[]> {
    return this.find({
      where: { id: In(ids) } as FindOptionsWhere<T>,
      // Always in the same order, so two requests for the same rows can't wait for each other.
      order: { id: 'ASC' } as FindOptionsOrder<T>,
      lock: ROW_LOCK,
    });
  }

  /** Inserts a row for the current tenant. A tenantId in `data` is ignored. */
  async insert(data: DeepPartial<T>): Promise<T> {
    const entity = this.repo.create({
      ...data,
      tenantId: RequestContext.tenantId,
    } as DeepPartial<T>);
    // insert() never updates: an id that already exists fails on the primary key.
    try {
      await this.repo.manager.transaction(async (em) => {
        await this.in(em).insert(entity as QueryDeepPartialEntity<T>);
        await this.record(em, null, entity);
      });
    } catch (e) {
      // Also covers a client-sent id that already exists, e.g. an offline record sent twice.
      if (isUniqueViolation(e)) {
        throw new EntityExistsException(this.repo.metadata.name, e);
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
    return this.repo.manager.transaction(async (em) => {
      const before = await this.lock(em, id);
      const repo = this.in(em);
      await repo.update(this.ownRow(id), changes as QueryDeepPartialEntity<T>);
      const after = await repo.findOneOrFail({ where: this.ownRow(id) });
      await this.record(em, before, after);
      return after;
    });
  }

  /** Soft-deletes the current tenant's row; NOT_FOUND for any other row. */
  async softDelete(id: string): Promise<void> {
    await this.repo.manager.transaction(async (em) => {
      const before = await this.lock(em, id);
      await this.in(em).softDelete(this.ownRow(id));
      await this.record(em, before, null);
    });
  }

  /** This repository, inside the transaction. */
  private in(em: EntityManager) {
    return em.getRepository<T>(this.repo.target);
  }

  /** Reads the row as it is before a write, and holds it so no other write gets in between. */
  private async lock(em: EntityManager, id: string): Promise<T> {
    const row = await this.in(em).findOne({
      where: this.ownRow(id),
      lock: ROW_LOCK,
    });
    if (!row) throw new EntityNotFoundException(this.repo.metadata.name);
    return row;
  }

  private record(em: EntityManager, before: T | null, after: T | null) {
    return recordChange(em, this.repo.metadata, { before, after });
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
}
