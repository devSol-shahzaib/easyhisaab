import { AuthenticationModule } from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    refreshTokens: false;
  }
}

@Module({
  imports: [
    UsersModule,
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
        // shortcut: access tokens only, until part 2 of the auth chunk adds the refresh token store.
        refreshToken: false,
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuth],
})
export class AuthModule {}
