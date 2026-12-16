import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './app.js';

describe('database (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('connects to the test database, never the dev one', async () => {
    const [{ db }] = await app
      .get(DataSource)
      .query<{ db: string }[]>('select current_database() as db');
    expect(db).toBe(new URL(process.env.DATABASE_URL!).pathname.slice(1));
    expect(db).not.toBe('easyhisaab');
  });

  it('has run the migrations before the tests', async () => {
    const [{ exists }] = await app
      .get(DataSource)
      .query<{ exists: boolean }[]>(
        "select to_regclass('public.migrations') is not null as exists",
      );
    expect(exists).toBe(true);
  });

  it('GET /api/v1/health/ready reports the database as up', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      info: { database: { status: 'up' } },
    });
  });

  it('GET /api/v1/health/ready returns 503 in the Terminus shape when the database is gone', async () => {
    const broken = await createTestApp();
    await broken.get(DataSource).destroy();
    const res = await request(broken.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(503);
    expect(res.body).toMatchObject({
      status: 'error',
      error: { database: { status: 'down' } },
    });
    await broken.close();
  });
});
