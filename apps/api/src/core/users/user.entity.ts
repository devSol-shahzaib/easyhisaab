import { Column, Entity, Index, Unique } from 'typeorm';
import { TenantScopedEntity } from '../tenancy/tenant-scoped.entity.js';

export const roles = ['owner', 'manager', 'staff'] as const;
export type Role = (typeof roles)[number];

@Entity('users')
// Email is unique across tenants so login needs only email and password.
// Soft-deleted users don't count, so their email can sign up again.
@Index('users_email_unique', ['email'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
// Lets other tables point at a user of their own tenant only.
@Unique(['tenantId', 'id'])
// Tenant-scoped, but login has to find a user before the tenant is known,
// so core reads this table with a plain repository.
export class User extends TenantScopedEntity {
  /** Always stored lowercased; the request schemas normalize it. */
  @Column('text')
  email: string;

  @Column('text')
  name: string;

  @Column({ type: 'enum', enum: roles, enumName: 'user_role' })
  role: Role;

  // Left out of normal selects so it can't end up in a response by accident.
  @Column('text', { select: false })
  passwordHash: string;
}
