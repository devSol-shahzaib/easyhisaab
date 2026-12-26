import { IdempotencyModule as NestIdempotencyModule } from '@nestjs/idempotency';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RequestContext } from '../tenancy/request-context.js';
import { IdempotencyKey } from './idempotency-key.entity.js';
import { PostgresIdempotencyStore } from './idempotency-key.store.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([IdempotencyKey]),
    // Global: its interceptor does nothing on routes without @IdempotentCreate().
    NestIdempotencyModule.forRoot({
      ttl: '24h',
      // Two users can pick the same key without seeing each other's answer.
      scope: () => RequestContext.userId,
      // Only successes are repeated, so a request that failed can be fixed and sent again with its key.
      storeIf: (status) => status < 400,
    }),
  ],
  providers: [PostgresIdempotencyStore],
})
export class IdempotencyModule {}
