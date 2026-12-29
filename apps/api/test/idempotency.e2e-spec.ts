import { IdempotencyStorage } from '@nestjs/idempotency';
import { idempotencyStoreContract } from '@nestjs/idempotency/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { IdempotencyKey } from '../src/core/idempotency/idempotency-key.entity.js';
import { createTestApp, resetDatabase } from './app.js';

const password = 'correct horse battery';
const cola = {
  name: 'Cola',
  sku: 'COLA',
  unit: 'piece',
  costPrice: 1,
  salePrice: 2,
};

describe('idempotency (e2e)', () => {
  let app: NestExpressApplication;
  let owner: string;
  let other: string;

  const signup = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signup')
      .send({ businessName: email, name: 'Owner', email, password })
      .expect(201);
    return res.body.data.accessToken as string;
  };
  const create = (path: string, body: object, key?: string, as = owner) => {
    const req = request(app.getHttpServer())
      .post(`/api/v1${path}`)
      .auth(as, { type: 'bearer' });
    if (key) void req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const count = async (path: string, as = owner) => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1${path}`)
      .auth(as, { type: 'bearer' })
      .expect(200);
    return (res.body.data as unknown[]).length;
  };
  const keys = () => app.get(DataSource).getRepository(IdempotencyKey);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    owner = await signup('owner@a.pk');
    other = await signup('owner@b.pk');
  });
  afterAll(() => app.close());

  it.each([
    ['/categories', { name: 'Drinks' }],
    ['/products', cola],
  ])('repeats the first answer of POST %s', async (path, body) => {
    const first = await create(path, body, 'k1').expect(201);
    const again = await create(path, body, 'k1').expect(201);
    expect(again.body).toEqual(first.body);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(again.headers['idempotent-replayed']).toBe('true');
    expect(await count(path)).toBe(1);
    expect(
      await count(
        '/audit-logs?entity=' + (path === '/products' ? 'Product' : 'Category'),
      ),
    ).toBe(1);
  });

  it('creates one product when the same request arrives several times at once', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => create('/products', cola, 'k1')),
    );
    expect(await count('/products')).toBe(1);
    expect(results.some((r) => r.status === 201)).toBe(true);
    // The rest got the same answer, or came while the first was still running.
    for (const r of results.filter((r) => r.status !== 201)) {
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('IDEMPOTENCY_KEY_IN_USE');
      expect(r.headers['retry-after']).toBe('1');
    }
  });

  it('refuses a key that is sent again with a different body', async () => {
    await create('/categories', { name: 'Drinks' }, 'k1').expect(201);
    const res = await create('/categories', { name: 'Snacks' }, 'k1');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await count('/categories')).toBe(1);
  });

  it('lets a failed request be fixed and sent again with its key', async () => {
    await create('/products', { ...cola, sku: '' }, 'k1').expect(400);
    await create('/products', cola, 'k1').expect(201);

    const taken = { ...cola, name: 'Cola 2' };
    await create('/products', taken, 'k2').expect(409);
    await create('/products', { ...taken, sku: 'COLA-2' }, 'k2').expect(201);
  });

  it('keeps the keys of two users apart', async () => {
    const mine = await create('/categories', { name: 'Drinks' }, 'k1');
    const theirs = await create('/categories', { name: 'Drinks' }, 'k1', other);
    expect(theirs.status).toBe(201);
    expect(theirs.body.data.id).not.toBe(mine.body.data.id);
    expect(await count('/categories', other)).toBe(1);
  });

  it('forgets a key after 24 hours', async () => {
    const body = { name: 'Drinks' };
    await create('/categories', body, 'k1').expect(201);
    const [key] = await keys().find();
    const hours = (key.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeCloseTo(24, 1);

    await keys().update(key.id, { expiresAt: new Date() });
    // It runs again, so the name is now taken, and the expired row is gone.
    await create('/categories', body, 'k1').expect(409);
    expect(await keys().count()).toBe(0);
  });

  it('works as before without a key, and refuses an invalid one', async () => {
    await create('/categories', { name: 'Drinks' }).expect(201);
    await create('/categories', { name: 'Drinks' }).expect(409);
    expect(await keys().count()).toBe(0);
    const res = await create('/categories', { name: 'x' }, 'k'.repeat(256));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_INVALID');
  });

  it('is documented in Swagger on the create routes only', async () => {
    const { body } = await request(app.getHttpServer()).get('/api/docs-json');
    const withKey = Object.entries(
      body.paths as Record<
        string,
        Record<string, { parameters?: { name: string }[] }>
      >,
    ).flatMap(([path, methods]) =>
      Object.entries(methods)
        .filter(([, op]) =>
          op.parameters?.some((p) => p.name === 'Idempotency-Key'),
        )
        .map(([method]) => `${method} ${path}`),
    );
    expect(withKey.sort()).toEqual([
      'post /api/v1/categories',
      'post /api/v1/products',
      'post /api/v1/stock-movements',
      'post /api/v1/suppliers',
    ]);
  });
});

describe('PostgresIdempotencyStore (e2e)', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });
  afterAll(() => app.close());

  // The package's own test cases for a store, expiry and races included.
  const cases = idempotencyStoreContract(
    () => app.get(IdempotencyStorage).source,
    { concurrent: true },
  );
  for (const c of cases) it(c.name, c.run);
});
