import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Tenant } from '../src/core/tenants/tenant.entity.js';
import { createTestApp, resetDatabase } from './app.js';

describe('database (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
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

  describe('AppEntity columns (on tenants)', () => {
    const repo = () => app.get(DataSource).getRepository(Tenant);

    it('generates a UUIDv7 id when the client sends none', async () => {
      const t = await repo().save(repo().create({ name: 'A' }));
      expect(t.id[14]).toBe('7');
      expect(t.createdAt).toBeInstanceOf(Date);
    });

    it('keeps an id the client sends', async () => {
      const id = '01900000-0000-7000-8000-000000000001';
      await repo().save(repo().create({ id, name: 'B' }));
      expect(await repo().findOneBy({ id })).not.toBeNull();
    });

    it('hides soft-deleted rows from normal queries', async () => {
      const t = await repo().save(repo().create({ name: 'C' }));
      await repo().softRemove(t);
      expect(await repo().findOneBy({ id: t.id })).toBeNull();
      expect(
        await repo().findOne({ where: { id: t.id }, withDeleted: true }),
      ).not.toBeNull();
    });
  });
});
