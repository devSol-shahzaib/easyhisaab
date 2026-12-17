import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/app.setup.js';
import { AppModule } from '../src/app.module.js';

/** Boots the real AppModule with the same setup as main.ts, plus any test-only modules. */
export async function createTestApp(extraModules: unknown[] = []) {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, ...(extraModules as never[])],
  }).compile();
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
