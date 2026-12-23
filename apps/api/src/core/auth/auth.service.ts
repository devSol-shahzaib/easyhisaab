import {
  PasswordHasher,
  RefreshTokenError,
  TokenService,
} from '@nestjs/authentication';
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { AppException } from '../http/app-exception.js';
import { User } from '../users/user.entity.js';
import {
  type LoginInput,
  type LoginResult,
  type Me,
  meSchema,
  userSchema,
  type WithRefreshToken,
} from './auth.schema.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async login({
    email,
    password,
  }: LoginInput): Promise<WithRefreshToken<LoginResult>> {
    const user = await this.users.findOne({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });
    // Verify even without a user: it takes the same time, so timing doesn't reveal which emails exist.
    const valid = await this.hasher.verify(password, user?.passwordHash);
    if (!user || !valid) {
      throw new AppException(
        'INVALID_CREDENTIALS',
        'Wrong email or password',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return {
      ...(await this.tokens.issue(user.id)),
      user: userSchema.parse(user),
    };
  }

  /** Swaps a refresh token for a new pair. Using one twice ends that login everywhere it was copied to. */
  async refresh(refreshToken: string) {
    try {
      return await this.tokens.refresh(refreshToken, {
        // The package doesn't know our users, so a deleted one is refused here.
        claims: async (claims, userId) => {
          if (await this.users.existsBy({ id: userId })) return claims;
          throw new RefreshTokenError('invalid');
        },
      });
    } catch (e) {
      if (!(e instanceof RefreshTokenError)) throw e;
      throw new AppException(
        'REFRESH_TOKEN_INVALID',
        'Your session has ended, log in again',
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  /** Ends this login only. An unknown token is ignored: the client is signed out either way. */
  async logout(refreshToken: string) {
    await this.tokens.revoke(refreshToken);
  }

  async me(user: User): Promise<Me> {
    const { tenant } = await this.users.findOneOrFail({
      where: { id: user.id },
      relations: { tenant: true },
    });
    return meSchema.parse({ user, tenant });
  }
}
