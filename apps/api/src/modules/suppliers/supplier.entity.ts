import { Column, Entity, Index, Unique } from 'typeorm';
import { TenantScopedEntity } from '../../core/tenancy/tenant-scoped.entity.js';

export const SUPPLIER_NAME_UNIQUE = 'suppliers_name_unique';

/** Someone the business buys stock from. */
@Entity('suppliers')
@Index(SUPPLIER_NAME_UNIQUE, ['tenantId', 'name'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
// Lets stock movements point at a supplier of their own tenant only.
@Unique(['tenantId', 'id'])
export class Supplier extends TenantScopedEntity {
  // citext ignores case, both for the unique index and when sorting.
  @Column('citext')
  name: string;

  /** As the user typed it, so mobile, landline and foreign numbers all fit. */
  @Column('text', { nullable: true })
  phone: string | null;

  @Column('text', { nullable: true })
  email: string | null;

  @Column('text', { nullable: true })
  address: string | null;

  @Column('text', { nullable: true })
  notes: string | null;
}
