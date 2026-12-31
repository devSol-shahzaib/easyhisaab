import { Policy } from '@nestjs/authorization';
import type { User } from '../../core/users/user.entity.js';

/** Alerts are for the people who order new stock. */
@Policy()
export class LowStockPolicy {
  read(user: User | null) {
    return user?.role === 'owner' || user?.role === 'manager';
  }
}
