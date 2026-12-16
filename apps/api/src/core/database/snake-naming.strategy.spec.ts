import { SnakeNamingStrategy, snakeCase } from './snake-naming.strategy.js';

describe('SnakeNamingStrategy', () => {
  const naming = new SnakeNamingStrategy();

  it('snake_cases camelCase names', () => {
    expect(snakeCase('createdAt')).toBe('created_at');
    expect(snakeCase('reorderLevel2Qty')).toBe('reorder_level2_qty');
    expect(snakeCase('id')).toBe('id');
  });

  it('uses snake_case for columns, keeping an explicit name as given', () => {
    expect(naming.columnName('tenantId', undefined, [])).toBe('tenant_id');
    expect(naming.columnName('tenantId', 'TenantRef', [])).toBe('TenantRef');
    expect(naming.columnName('city', undefined, ['billingAddress'])).toBe(
      'billing_address_city',
    );
  });

  it('uses snake_case for relation and join columns', () => {
    expect(naming.joinColumnName('supplier', 'id')).toBe('supplier_id');
    expect(naming.joinTableColumnName('product', 'id')).toBe('product_id');
  });
});
