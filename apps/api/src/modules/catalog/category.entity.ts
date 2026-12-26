import { Column, Entity, Index } from 'typeorm';
import { TenantScopedEntity } from '../../core/tenancy/tenant-scoped.entity.js';

export const CATEGORY_NAME_UNIQUE = 'categories_name_unique';

/** A group of products, such as "Drinks". Categories have no sub-categories. */
@Entity('categories')
@Index(CATEGORY_NAME_UNIQUE, ['tenantId', 'name'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
export class Category extends TenantScopedEntity {
  // citext ignores case, both for the unique index and when sorting.
  @Column('citext')
  name: string;
}
