import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppEntity } from '../database/app.entity.js';
import { Tenant } from '../tenants/tenant.entity.js';

export const roles = ['owner', 'manager', 'staff'] as const;
export type Role = (typeof roles)[number];

@Entity('users')
// Email is unique across tenants so login needs only email and password.
// Soft-deleted users don't count, so their email can sign up again.
@Index('users_email_unique', ['email'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
export class User extends AppEntity {
  @Index()
  @Column('uuid')
  tenantId: string;

  @ManyToOne(() => Tenant, { onDelete: 'RESTRICT' })
  @JoinColumn()
  tenant?: Tenant;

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
