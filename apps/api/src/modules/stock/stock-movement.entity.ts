import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { numberTransformer } from '../../core/database/number.transformer.js';
import { TenantScopedEntity } from '../../core/tenancy/tenant-scoped.entity.js';
import { User } from '../../core/users/user.entity.js';
import { Product } from '../catalog/product.entity.js';
import { Supplier } from '../suppliers/supplier.entity.js';

export const movementTypes = [
  'purchase',
  'sale',
  'customer_return',
  'supplier_return',
  'adjustment',
] as const;
export type MovementType = (typeof movementTypes)[number];

/**
 * One change to the stock of one product. The stock of a product is the sum of
 * these, so they are only ever added, never edited or deleted.
 */
@Entity('stock_movements')
// The whole history, newest first, and that of one product or supplier.
@Index(['tenantId', 'id'])
@Index(['tenantId', 'productId', 'id'])
@Index(['tenantId', 'supplierId', 'id'])
export class StockMovement extends TenantScopedEntity {
  /** The same for everything recorded in one request, such as one delivery. */
  @Column('uuid')
  batchId: string;

  @Column({ type: 'enum', enum: movementTypes, enumName: 'movement_type' })
  type: MovementType;

  @Column('uuid')
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
    { name: 'product_id', referencedColumnName: 'id' },
  ])
  product?: Product;

  /** Above zero when stock came in, below zero when it went out. */
  @Column('numeric', {
    precision: 14,
    scale: 3,
    transformer: numberTransformer,
  })
  quantity: number;

  /** What one unit cost in a purchase, or sold for in a sale, in the smallest unit of the currency. */
  @Column('bigint', { nullable: true, transformer: numberTransformer })
  unitPrice: number | null;

  @Column('uuid', { nullable: true })
  supplierId: string | null;

  @ManyToOne(() => Supplier, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
    { name: 'supplier_id', referencedColumnName: 'id' },
  ])
  supplier?: Supplier | null;

  @Column('text', { nullable: true })
  note: string | null;

  /** Who recorded it. Null when a background job did. */
  @Column('uuid', { nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
    { name: 'user_id', referencedColumnName: 'id' },
  ])
  user?: User | null;
}
