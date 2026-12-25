import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { LoginAttempts } from './login-attempts.js';
import { REFRESH_TOKEN_DAYS, RefreshCookie } from './refresh-cookie.js';
import { RefreshToken, RefreshTokenFamily } from './refresh-token.entity.js';
import { PostgresRefreshTokenStore } from './refresh-token.store.js';

@Module({
  imports: [
    UsersModule,
    TypeOrmModule.forFeature([RefreshToken, RefreshTokenFamily]),
    // Global: its guard protects every route that is not @Public(), and any module can inject its services.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET', { infer: true }),
          issuer: 'easyhisaab',
          audience: 'easyhisaab',
          ttl: '15m',
        },
        // Each refresh gives a new 30-day token, but after 90 days the user has to log in again.
        refreshToken: { ttl: `${REFRESH_TOKEN_DAYS}d`, absoluteTtl: '90d' },
      }),
    }),
    // Global, and listed after authentication because its guard needs the user. It refuses any route
    // that has no @Can(), @Can.Anyone() or @Public().
    AuthorizationModule.forRoot(),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuth,
    LoginAttempts,
    PostgresRefreshTokenStore,
    RefreshCookie,
  ],
  exports: [RefreshCookie],
})
export class AuthModule {}
