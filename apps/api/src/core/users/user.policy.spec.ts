import type { Role, User } from './user.entity.js';
import { UserPolicy } from './user.policy.js';

describe('UserPolicy', () => {
  const policy = new UserPolicy();
  const user = (role: Role) => ({ role }) as User;

  it.each<[Role, Role[]]>([
    ['owner', ['manager', 'staff']],
    ['manager', ['staff']],
    ['staff', []],
  ])('%s manages only %j', (role, managed) => {
    const all: Role[] = ['owner', 'manager', 'staff'];
    expect(all.filter((r) => policy.manageRole(user(role), r))).toEqual(
      managed,
    );
    expect(policy.manageTeam(user(role))).toBe(managed.length > 0);
  });

  it('allows nothing when nobody is signed in', () => {
    expect(policy.manageTeam(null)).toBe(false);
    expect(policy.manageRole(null, 'staff')).toBe(false);
  });
});
