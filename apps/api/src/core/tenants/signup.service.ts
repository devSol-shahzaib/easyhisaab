import { HttpStatus, Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { DataSource, QueryFailedError } from 'typeorm';
import { AppException } from '../http/app-exception.js';
import { User } from '../users/user.entity.js';
import type { SignupInput, SignupResult } from './signup.schema.js';
import { Tenant } from './tenant.entity.js';

@Injectable()
export class SignupService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly hasher: PasswordHasher,
  ) {}

  /** Creates the tenant and its owner together: neither exists without the other. */
  async signup(input: SignupInput): Promise<SignupResult> {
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
        return {
          tenant: {
            id: tenant.id,
            name: tenant.name,
            currency: tenant.currency,
          },
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
          },
        };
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

function isUniqueViolation(e: unknown, constraint: string) {
  if (!(e instanceof QueryFailedError)) return false;
  const err = e.driverError as { code?: string; constraint?: string };
  return err.code === '23505' && err.constraint === constraint;
}
