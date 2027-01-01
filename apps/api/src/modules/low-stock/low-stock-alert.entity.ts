import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { numberTransformer } from '../../core/database/number.transformer.js';
import { TenantScopedEntity } from '../../core/tenancy/tenant-scoped.entity.js';
import { Product } from '../catalog/product.entity.js';

/** A product ran low. Open until its stock is above the reorder level again. */
@Entity('low_stock_alerts')
@Index(['tenantId', 'id'])
@Index('low_stock_alerts_open_unique', ['tenantId', 'productId'], {
  unique: true,
  where: 'closed_at IS NULL AND deleted_at IS NULL',
})
export class LowStockAlert extends TenantScopedEntity {
  @Column('uuid')
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
    { name: 'product_id', referencedColumnName: 'id' },
  ])
  product?: Product;

  /** The stock when the alert opened. */
  @Column('numeric', {
    precision: 14,
    scale: 3,
    transformer: numberTransformer,
  })
  stock: number;

  /** The reorder level when the alert opened. */
  @Column('numeric', {
    precision: 14,
    scale: 3,
    transformer: numberTransformer,
  })
  reorderLevel: number;

  @Column('timestamptz', { nullable: true })
  closedAt: Date | null;
}
