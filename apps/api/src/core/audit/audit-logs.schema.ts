import { z } from 'zod';
import { isoDateSchema } from '../http/iso-date.schema.js';
import { pageQuerySchema } from '../http/pagination.js';
import { auditActions } from './audit-log.entity.js';

export const auditLogQuerySchema = pageQuerySchema.extend({
  entity: z
    .string()
    .max(100)
    .optional()
    .describe('What was changed, such as `User` or `Invite`'),
  entityId: z.uuid().optional().describe('The history of one row'),
  userId: z.uuid().optional().describe('Changes made by this user'),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const auditLogSchema = z.object({
  id: z.uuid(),
  user: z
    .object({ id: z.uuid(), name: z.string() })
    .nullable()
    .describe('Null when a background job made the change'),
  action: z.enum(auditActions),
  entity: z.string(),
  entityId: z.uuid(),
  changes: z.record(
    z.string(),
    z.object({ from: z.unknown(), to: z.unknown() }),
  ),
  requestId: z.string().nullable(),
  createdAt: isoDateSchema,
});
