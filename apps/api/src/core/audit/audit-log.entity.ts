import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { TenantScopedEntity } from '../tenancy/tenant-scoped.entity.js';
import { User } from '../users/user.entity.js';

export const auditActions = ['created', 'updated', 'deleted'] as const;
export type AuditAction = (typeof auditActions)[number];

export type Changes = Record<string, { from: unknown; to: unknown }>;

/** One change to one row. Entries are only ever added, never edited or deleted. */
@Entity('audit_logs')
// The whole log, newest first, and the history of one row.
@Index(['tenantId', 'id'])
@Index(['tenantId', 'entityId'])
export class AuditLog extends TenantScopedEntity {
  /** Who made the change. Null when a background job did. */
  @Column('uuid', { nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
    { name: 'user_id', referencedColumnName: 'id' },
  ])
  user?: User | null;

  @Column({ type: 'enum', enum: auditActions, enumName: 'audit_action' })
  action: AuditAction;

  /** Entity class name, such as `User`. */
  @Column('text')
  entity: string;

  @Column('uuid')
  entityId: string;

  @Column('jsonb')
  changes: Changes;

  /** The `x-request-id` of the request, to find its line in the server logs. */
  @Column('text', { nullable: true })
  requestId: string | null;
}
