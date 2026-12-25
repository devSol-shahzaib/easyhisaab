import { TokenService } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable } from '@nestjs/common';
import type { PageQuery } from '../http/pagination.js';
import { EntityNotFoundException } from '../tenancy/tenancy.errors.js';
import { InjectTenantRepository } from '../tenancy/tenancy.module.js';
import type { TenantRepository } from '../tenancy/tenant.repository.js';
import { User } from './user.entity.js';
import { UserPolicy } from './user.policy.js';
import type { ChangeRoleInput } from './users.schema.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectTenantRepository(User)
    private readonly users: TenantRepository<User>,
    private readonly authorization: AuthorizationService,
    private readonly tokens: TokenService,
  ) {}

  list(page: PageQuery) {
    return this.users.findPage(page, { order: 'ASC' });
  }

  /** Needs permission over both the old and the new role, so managers can't promote anyone. */
  async changeRole(actor: User, id: string, { role }: ChangeRoleInput) {
    await this.checkCanManage(actor, id);
    await this.authorization.authorize(UserPolicy, 'manageRole', actor, role);
    return this.users.update(id, { role });
  }

  /** Locks the user out at once. Their row stays, so records that point at it keep working. */
  async remove(actor: User, id: string) {
    await this.checkCanManage(actor, id);
    await this.users.softDelete(id);
    await this.tokens.revokeAll(id);
  }

  /** Throws unless the user exists in this business and the actor may manage them. */
  private async checkCanManage(actor: User, id: string) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new EntityNotFoundException('User');
    await this.authorization.authorize(
      UserPolicy,
      'manageRole',
      actor,
      user.role,
    );
  }
}
