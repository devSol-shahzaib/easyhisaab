import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { AuditModule } from './core/audit/audit.module.js';
import { AuthModule } from './core/auth/auth.module.js';
import { type Env, validateEnv } from './core/config/env.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthModule } from './core/health/health.module.js';
import { InvitesModule } from './core/invites/invites.module.js';
import { loggerConfig } from './core/logging/logger.config.js';
import { RequestContextModule } from './core/tenancy/request-context.js';
import { TenantsModule } from './core/tenants/tenants.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        loggerConfig({
          NODE_ENV: config.get('NODE_ENV', { infer: true }),
          LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
        }),
    }),
    RequestContextModule,
    DatabaseModule,
    AuthModule,
    HealthModule,
    TenantsModule,
    InvitesModule,
    AuditModule,
  ],
})
export class AppModule {}
