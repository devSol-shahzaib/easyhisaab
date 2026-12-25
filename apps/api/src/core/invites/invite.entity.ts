import { Column, Entity, Index } from 'typeorm';
import { TenantScopedEntity } from '../tenancy/tenant-scoped.entity.js';
import { type Role, roles } from '../users/user.entity.js';

/** An offer to join a business with a given role. Cancelling one soft-deletes it. */
@Entity('invites')
@Index('invites_pending_unique', ['tenantId', 'email'], {
  unique: true,
  where: 'accepted_at IS NULL AND deleted_at IS NULL',
})
export class Invite extends TenantScopedEntity {
  @Column('text')
  email: string;

  @Column({ type: 'enum', enum: roles, enumName: 'user_role' })
  role: Role;

  /** SHA-256 of the token. The token itself is shown once, to whoever sent the invite. */
  // Left out of normal selects, which also keeps it out of the audit log.
  @Column('text', { unique: true, select: false })
  tokenHash: string;

  @Column('timestamptz')
  expiresAt: Date;

  @Column('timestamptz', { nullable: true })
  acceptedAt: Date | null;
}
