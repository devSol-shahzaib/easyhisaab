import { Policy } from '@nestjs/authorization';
import type { User } from '../../core/users/user.entity.js';

/** Only owners and managers see suppliers: who the business buys from is as private as what it pays. */
@Policy()
export class SupplierPolicy {
  manage(user: User | null) {
    return user?.role === 'owner' || user?.role === 'manager';
  }
}
