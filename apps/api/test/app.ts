import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import type { Queue } from 'bullmq';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/app.setup.js';
import { AppModule } from '../src/app.module.js';
import { DAILY_SUMMARY_QUEUE } from '../src/modules/daily-summary/daily-summary.processor.js';
import { LOW_STOCK_QUEUE } from '../src/modules/low-stock/low-stock.queue.js';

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

/** Waits until the background jobs started so far have finished. */
export async function jobsDone(app: NestExpressApplication) {
  for (const name of [LOW_STOCK_QUEUE, DAILY_SUMMARY_QUEUE]) {
    const queue = app.get<Queue>(getQueueToken(name));
    await vi.waitFor(
      async () =>
        expect(await queue.getJobCountByTypes('waiting', 'active')).toBe(0),
      { timeout: 5000, interval: 10 },
    );
  }
}

/** Empties every entity table so each test file starts clean. The migrations table is left alone. */
export async function resetDatabase(app: NestExpressApplication) {
  // A job that is still running could block the truncate.
  await jobsDone(app);
  const ds = app.get(DataSource);
  const tables = ds.entityMetadatas.map((m) => `"${m.tableName}"`).join(', ');
  if (tables) await ds.query(`TRUNCATE ${tables} CASCADE`);
}

/**
 * Holds a row until every request waits for it, then lets them all go, so they
 * really do run into each other. Returns their responses.
 */
export async function whileHeld(
  app: NestExpressApplication,
  { table, id }: { table: string; id: string },
  requests: () => request.Test[],
): Promise<request.Response[]> {
  // A job waiting for the same row would be counted as a request.
  await jobsDone(app);
  const db = app.get(DataSource);
  const sent = await db.transaction(async (holder) => {
    await holder.query(`SELECT FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
    const tests = requests();
    const all = Promise.all(tests);
    // From another connection: inside a transaction pg_stat_activity never changes.
    await vi.waitFor(async () => {
      const [row] = await db.query<{ waiting: number }[]>(
        `SELECT count(*)::int AS waiting FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      expect(row.waiting).toBe(tests.length);
    }, 4000);
    // In an object, so that the transaction ends without waiting for the requests.
    return { all };
  });
  return sent.all;
}
