import { Policy } from '@nestjs/authorization';
import type { User } from '../users/user.entity.js';

@Policy()
export class AuditLogPolicy {
  /** Owner only: the log also shows what managers do. */
  read(user: User | null) {
    return user?.role === 'owner';
  }
}
