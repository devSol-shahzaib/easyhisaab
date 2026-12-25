import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Logger } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/app.setup.js';
import { AppModule } from '../src/app.module.js';

// Every test request comes from one IP address, so with real counts a file would soon run into the limits.
const countNothing: ThrottlerStorage = {
  increment: () =>
    Promise.resolve({
      totalHits: 0,
      timeToExpire: 0,
      isBlocked: false,
      timeToBlockExpire: 0,
    }),
};

/**
 * Boots the real AppModule with the same setup as main.ts, plus any test-only modules.
 * Rate limits are off unless `rateLimits` is set.
 */
export async function createTestApp(
  extraModules: unknown[] = [],
  { rateLimits = false } = {},
) {
  const builder = Test.createTestingModule({
    imports: [AppModule, ...(extraModules as never[])],
  });
  if (!rateLimits)
    builder.overrideProvider(ThrottlerStorage).useValue(countNothing);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  configureApp(app);
  await app.init();
  return app;
}

/** Empties every entity table so each test file starts clean. The migrations table is left alone. */
export async function resetDatabase(app: NestExpressApplication) {
  const ds = app.get(DataSource);
  const tables = ds.entityMetadatas.map((m) => `"${m.tableName}"`).join(', ');
  if (tables) await ds.query(`TRUNCATE ${tables} CASCADE`);
}
