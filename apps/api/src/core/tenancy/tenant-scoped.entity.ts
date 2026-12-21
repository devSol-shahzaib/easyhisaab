import { Column, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppEntity } from '../database/app.entity.js';
import { Tenant } from '../tenants/tenant.entity.js';

/** Base for every table that belongs to one tenant. Query these through TenantRepository. */
export abstract class TenantScopedEntity extends AppEntity {
  @Index()
  @Column('uuid')
  tenantId: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn()
  tenant?: Tenant;
}
