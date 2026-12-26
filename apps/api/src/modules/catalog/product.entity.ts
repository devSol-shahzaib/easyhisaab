import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
import { numberTransformer } from '../../core/database/number.transformer.js';
import { TenantScopedEntity } from '../../core/tenancy/tenant-scoped.entity.js';
import { Category } from './category.entity.js';

/** Units sold only as a whole. The others allow fractions, such as 1.5 kg. */
export const wholeUnits = ['piece', 'box', 'pack'] as const;
export const units = [
  ...wholeUnits,
  'kg',
  'g',
  'litre',
  'ml',
  'metre',
] as const;
export type Unit = (typeof units)[number];

/** Half a kilo exists, half a piece does not. */
export const fitsUnit = (quantity: number, unit: Unit) =>
  Number.isInteger(quantity) ||
  !(wholeUnits as readonly string[]).includes(unit);

export const PRODUCT_SKU_UNIQUE = 'products_sku_unique';
export const PRODUCT_BARCODE_UNIQUE = 'products_barcode_unique';

/** Something the business sells. How much is in stock comes from stock movements, not from here. */
@Entity('products')
@Index(PRODUCT_SKU_UNIQUE, ['tenantId', 'sku'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
// Postgres never counts two nulls as equal, so many products can have no barcode.
@Index(PRODUCT_BARCODE_UNIQUE, ['tenantId', 'barcode'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
// The list, sorted by name, and the products of one category.
@Index(['tenantId', 'name', 'id'])
@Index(['tenantId', 'categoryId'])
// Lets stock movements point at a product of their own tenant only.
@Unique(['tenantId', 'id'])
export class Product extends TenantScopedEntity {
  @Column('citext')
  name: string;

  /** The business's own code for the product. */
  @Column('citext')
  sku: string;

  @Column('text', { nullable: true })
  barcode: string | null;

  @Column({ type: 'enum', enum: units, enumName: 'product_unit' })
  unit: Unit;

  /** In the smallest unit of the tenant's currency, such as paisa. */
  @Column('bigint', { transformer: numberTransformer })
  costPrice: number;

  /** In the smallest unit of the tenant's currency, such as paisa. */
  @Column('bigint', { transformer: numberTransformer })
  salePrice: number;

  /** Stock at or below this counts as low. */
  @Column('numeric', {
    precision: 14,
    scale: 3,
    transformer: numberTransformer,
  })
  reorderLevel: number;

  @Column('uuid', { nullable: true })
  categoryId: string | null;

  @ManyToOne(() => Category, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
    { name: 'category_id', referencedColumnName: 'id' },
  ])
  category?: Category | null;
}
