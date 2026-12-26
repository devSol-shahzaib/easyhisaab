import { Policy } from '@nestjs/authorization';
import type { User } from '../../core/users/user.entity.js';

/** Everyone in the business sees the catalog; owners and managers change it and see what products cost. */
@Policy()
export class CatalogPolicy {
  manage(user: User | null) {
    return user?.role === 'owner' || user?.role === 'manager';
  }
}
