import { isDeepStrictEqual } from 'node:util';
import type { EntityManager, EntityMetadata, ObjectLiteral } from 'typeorm';
import { RequestContext } from '../tenancy/request-context.js';
import type { TenantScopedEntity } from '../tenancy/tenant-scoped.entity.js';
import { AuditLog, type Changes } from './audit-log.entity.js';

// Already said by the entry itself.
const SKIPPED = ['id', 'tenantId', 'createdAt', 'updatedAt', 'deletedAt'];

type Row = TenantScopedEntity | null;

/**
 * Adds the audit entry for one changed row: no `before` means created, no `after`
 * means deleted. Pass the transaction's manager, so the change and its entry are
 * saved together. TenantRepository calls this; only writes that bypass it need to.
 */
export async function recordChange(
  em: EntityManager,
  metadata: EntityMetadata,
  { before, after }: { before: Row; after: Row },
  userId = RequestContext.userId,
) {
  const changes: ObjectLiteral = diff(metadata, before, after);
  if (before && after && !Object.keys(changes).length) return;

  const row = (after ?? before)!;
  await em.insert(AuditLog, {
    tenantId: row.tenantId,
    userId: userId ?? null,
    action: !before ? 'created' : !after ? 'deleted' : 'updated',
    entity: metadata.name,
    entityId: row.id,
    changes,
    requestId: RequestContext.requestId ?? null,
  });
}

function diff(metadata: EntityMetadata, before: Row, after: Row): Changes {
  const changes: Changes = {};
  for (const column of metadata.columns) {
    // Columns marked `select: false` hold secrets, such as password hashes.
    if (!column.isSelect || SKIPPED.includes(column.propertyName)) continue;
    const from: unknown = (before && column.getEntityValue(before)) ?? null;
    const to: unknown = (after && column.getEntityValue(after)) ?? null;
    if (!isDeepStrictEqual(from, to)) {
      changes[column.propertyName] = { from, to };
    }
  }
  return changes;
}
