import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PinoLogger } from 'nestjs-pino';
import type { Repository } from 'typeorm';
import { RequestContext } from '../tenancy/request-context.js';
import { User } from '../users/user.entity.js';

/** Turns a valid access token into the current user and tenant. Runs on every route that is not `@Public()`. */
@Injectable()
export class JwtAuth extends JwtBearerProvider<User> {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly logger: PinoLogger,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  // The token holds only the user id. Loading the row each time means a deleted
  // user or a changed role takes effect now, not when the token expires.
  protected async validate({ sub }: JwtClaims) {
    if (!sub) return null;
    const user = await this.users.findOneBy({ id: sub });
    if (!user) return null;
    RequestContext.setTenantId(user.tenantId);
    RequestContext.setUserId(user.id);
    this.logger.assign({ userId: user.id, tenantId: user.tenantId });
    return user;
  }
}
