import { PasswordHasher, TokenService } from '@nestjs/authentication';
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
} from './auth.schema.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async login({ email, password }: LoginInput): Promise<LoginResult> {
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

  async me(user: User): Promise<Me> {
    const { tenant } = await this.users.findOneOrFail({
      where: { id: user.id },
      relations: { tenant: true },
    });
    return meSchema.parse({ user, tenant });
  }
}
