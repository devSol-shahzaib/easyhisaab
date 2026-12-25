import { createHash, randomBytes } from 'node:crypto';
import { PasswordHasher } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan, type Repository } from 'typeorm';
import { recordChange } from '../audit/record-change.js';
import { isUniqueViolation } from '../database/errors.js';
import type { PageQuery } from '../http/pagination.js';
import { EntityNotFoundException } from '../tenancy/tenancy.errors.js';
import { InjectTenantRepository } from '../tenancy/tenancy.module.js';
import type { TenantRepository } from '../tenancy/tenant.repository.js';
import { EmailTakenException } from '../users/user.errors.js';
import { User } from '../users/user.entity.js';
import { UserPolicy } from '../users/user.policy.js';
import { Invite } from './invite.entity.js';
import { InviteInvalidException } from './invites.errors.js';
import type { AcceptInviteInput, CreateInviteInput } from './invites.schema.js';

const INVITE_DAYS = 7;

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class InvitesService {
  constructor(
    @InjectTenantRepository(Invite)
    private readonly invites: TenantRepository<Invite>,
    // Not limited to the tenant: an email can have only one account across all businesses.
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly authorization: AuthorizationService,
    private readonly hasher: PasswordHasher,
  ) {}

  /** Invites someone, or replaces their pending invite: the old token stops working. */
  async create(user: User, { email, role }: CreateInviteInput) {
    await this.authorization.authorize(UserPolicy, 'manageRole', user, role);
    if (await this.users.existsBy({ email })) throw new EmailTakenException();

    const token = randomBytes(32).toString('base64url');
    const values = {
      role,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    };
    const pending = await this.invites.findOne({
      where: { email, acceptedAt: IsNull() },
    });
    if (!pending) {
      return { ...(await this.invites.insert({ email, ...values })), token };
    }
    // Replacing ends the old invite, so it needs the same permission as cancelling it.
    await this.authorization.authorize(
      UserPolicy,
      'manageRole',
      user,
      pending.role,
    );
    return { ...(await this.invites.update(pending.id, values)), token };
  }

  listPending(page: PageQuery) {
    return this.invites.findPage(page, {
      where: { acceptedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: 'DESC',
    });
  }

  async cancel(user: User, id: string) {
    const invite = await this.invites.findOne({
      where: { id, acceptedAt: IsNull() },
    });
    if (!invite) throw new EntityNotFoundException('Invite');
    await this.authorization.authorize(
      UserPolicy,
      'manageRole',
      user,
      invite.role,
    );
    await this.invites.softDelete(id);
  }

  /** Creates the account the invite promises. The business, email and role come from the invite. */
  async accept({ token, name, password }: AcceptInviteInput) {
    const tokenHash = hashToken(token);
    const passwordHash = await this.hasher.hash(password);
    try {
      return await this.dataSource.transaction(async (em) => {
        const now = new Date();
        // One conditional update, so an invite accepted twice at once creates one account.
        const { affected } = await em.update(
          Invite,
          {
            tokenHash,
            acceptedAt: IsNull(),
            deletedAt: IsNull(),
            expiresAt: MoreThan(now),
          },
          { acceptedAt: now },
        );
        if (!affected) throw new InviteInvalidException();
        const { tenantId, email, role } = await em.findOneByOrFail(Invite, {
          tokenHash,
        });
        const user = await em.save(
          em.create(User, { tenantId, email, role, name, passwordHash }),
        );
        // Nobody is signed in here, so the new user counts as the one who did it.
        await recordChange(
          em,
          this.users.metadata,
          { before: null, after: user },
          user.id,
        );
        return user;
      });
    } catch (e) {
      // They signed up on their own after being invited.
      if (isUniqueViolation(e, 'users_email_unique'))
        throw new EmailTakenException();
      throw e;
    }
  }
}
