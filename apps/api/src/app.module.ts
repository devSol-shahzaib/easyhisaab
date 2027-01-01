import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuditModule } from './core/audit/audit.module.js';
import { AuthModule } from './core/auth/auth.module.js';
import { type Env, validateEnv } from './core/config/env.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthModule } from './core/health/health.module.js';
import { IdempotencyModule } from './core/idempotency/idempotency.module.js';
import { InvitesModule } from './core/invites/invites.module.js';
import { JobsModule } from './core/jobs/jobs.module.js';
import { loggerConfig } from './core/logging/logger.config.js';
import { RequestContextModule } from './core/tenancy/request-context.js';
import { TenantsModule } from './core/tenants/tenants.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { DailySummaryModule } from './modules/daily-summary/daily-summary.module.js';
import { LowStockModule } from './modules/low-stock/low-stock.module.js';
import { StockModule } from './modules/stock/stock.module.js';
import { SuppliersModule } from './modules/suppliers/suppliers.module.js';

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
    // Each route counts requests per IP address. Routes that check a password or token set a lower limit with @Throttle().
    // shortcut: counts live in memory, move them to Redis when more than one copy of the api runs.
    ThrottlerModule.forRoot({
      throttlers: [{ limit: 20, ttl: minutes(1) }],
      errorMessage: 'Too many requests, try again later',
    }),
    RequestContextModule,
    DatabaseModule,
    JobsModule,
    // Before auth, so its interceptor is the outermost one, as the package asks for.
    IdempotencyModule,
    AuthModule,
    HealthModule,
    TenantsModule,
    InvitesModule,
    AuditModule,
    CatalogModule,
    SuppliersModule,
    StockModule,
    LowStockModule,
    DailySummaryModule,
  ],
  // Runs before the authentication guard, so requests without a valid token count too.
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
