import { Policy } from '@nestjs/authorization';
import type { User } from '../../core/users/user.entity.js';

/** Summaries show what the stock cost, which staff don't see. */
@Policy()
export class DailySummaryPolicy {
  read(user: User | null) {
    return user?.role === 'owner' || user?.role === 'manager';
  }
}
