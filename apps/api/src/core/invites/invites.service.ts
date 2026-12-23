import { createHash, randomBytes } from 'node:crypto';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan, type Repository } from 'typeorm';
import {
  type LoginResult,
  userSchema,
  type WithRefreshToken,
} from '../auth/auth.schema.js';
import { isUniqueViolation } from '../database/errors.js';
import { AppException } from '../http/app-exception.js';
import { InjectTenantRepository } from '../tenancy/tenancy.module.js';
import type { TenantRepository } from '../tenancy/tenant.repository.js';
import { emailTaken } from '../users/email-taken.js';
import { User } from '../users/user.entity.js';
import { UserPolicy } from '../users/user.policy.js';
import { Invite } from './invite.entity.js';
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
    private readonly tokens: TokenService,
  ) {}

  /** Invites someone, or replaces their pending invite: the old token stops working. */
  async create(user: User, { email, role }: CreateInviteInput) {
    await this.authorization.authorize(UserPolicy, 'manageRole', user, role);
    if (await this.users.existsBy({ email })) throw emailTaken();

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

  listPending() {
    return this.invites.find({
      where: { acceptedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { id: 'DESC' },
    });
  }

  async cancel(user: User, id: string) {
    const invite = await this.invites.findOne({
      where: { id, acceptedAt: IsNull() },
    });
    if (!invite) {
      throw new AppException(
        'NOT_FOUND',
        'Invite not found',
        HttpStatus.NOT_FOUND,
      );
    }
    await this.authorization.authorize(
      UserPolicy,
      'manageRole',
      user,
      invite.role,
    );
    await this.invites.softDelete(id);
  }

  /** Creates the account the invite promises and signs it in. The business, email and role come from the invite. */
  async accept(
    input: AcceptInviteInput,
  ): Promise<WithRefreshToken<LoginResult>> {
    const user = await this.createInvitedUser(input);
    return {
      ...(await this.tokens.issue(user.id)),
      user: userSchema.parse(user),
    };
  }

  private async createInvitedUser({
    token,
    name,
    password,
  }: AcceptInviteInput) {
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
        if (!affected) {
          throw new AppException(
            'INVITE_INVALID',
            'This invite is not valid any more, ask for a new one',
          );
        }
        const { tenantId, email, role } = await em.findOneByOrFail(Invite, {
          tokenHash,
        });
        return em.save(
          em.create(User, { tenantId, email, role, name, passwordHash }),
        );
      });
    } catch (e) {
      // They signed up on their own after being invited.
      if (isUniqueViolation(e, 'users_email_unique')) throw emailTaken();
      throw e;
    }
  }
}
