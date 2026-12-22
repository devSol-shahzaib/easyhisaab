import { HttpStatus, Injectable } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { DataSource } from 'typeorm';
import {
  tenantSchema,
  userSchema,
  type WithRefreshToken,
} from '../auth/auth.schema.js';
import { isUniqueViolation } from '../database/errors.js';
import { AppException } from '../http/app-exception.js';
import { User } from '../users/user.entity.js';
import type { SignupInput, SignupResult } from './signup.schema.js';
import { Tenant } from './tenant.entity.js';

@Injectable()
export class SignupService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  /** Creates the tenant and its owner together: neither exists without the other. */
  async signup(input: SignupInput): Promise<WithRefreshToken<SignupResult>> {
    const { tenant, user } = await this.createTenantWithOwner(input);
    return {
      ...(await this.tokens.issue(user.id)),
      tenant: tenantSchema.parse(tenant),
      user: userSchema.parse(user),
    };
  }

  private async createTenantWithOwner(input: SignupInput) {
    const passwordHash = await this.hasher.hash(input.password);
    try {
      return await this.dataSource.transaction(async (em) => {
        const tenant = await em.save(
          em.create(Tenant, {
            name: input.businessName,
            currency: input.currency,
          }),
        );
        const user = await em.save(
          em.create(User, {
            tenantId: tenant.id,
            email: input.email,
            name: input.name,
            role: 'owner',
            passwordHash,
          }),
        );
        return { tenant, user };
      });
    } catch (e) {
      // The unique index decides, so two signups racing for one email can't both win.
      if (isUniqueViolation(e, 'users_email_unique')) {
        throw new AppException(
          'EMAIL_TAKEN',
          'An account with this email already exists',
          HttpStatus.CONFLICT,
        );
      }
      throw e;
    }
  }
}
