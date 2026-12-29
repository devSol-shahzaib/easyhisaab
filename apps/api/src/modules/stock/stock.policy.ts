import { Policy } from '@nestjs/authorization';
import type { User } from '../../core/users/user.entity.js';
import type { MovementType } from './stock-movement.entity.js';

const staffTypes: readonly MovementType[] = ['sale', 'customer_return'];

@Policy()
export class StockPolicy {
  /** The history shows what products cost and who supplied them, so staff can't see it. */
  readHistory(user: User | null) {
    return user?.role === 'owner' || user?.role === 'manager';
  }

  /** Staff record what happens at the till. The rest is for owners and managers. */
  record(user: User | null, type: MovementType) {
    return this.readHistory(user) || (!!user && staffTypes.includes(type));
  }
}
