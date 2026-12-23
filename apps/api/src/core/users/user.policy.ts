import { Policy } from '@nestjs/authorization';
import type { Role, User } from './user.entity.js';

// Nobody manages an owner: each business has exactly one, set at signup.
const manages: Record<Role, readonly Role[]> = {
  owner: ['manager', 'staff'],
  manager: ['staff'],
  staff: [],
};

/** Who may manage the people of a business. */
@Policy()
export class UserPolicy {
  /** See the team, and reach the routes that manage it. */
  manageTeam(user: User | null) {
    return !!user && manages[user.role].length > 0;
  }

  /** Act on a person or an invite with this role. */
  manageRole(user: User | null, role: Role) {
    return !!user && manages[user.role].includes(role);
  }
}
