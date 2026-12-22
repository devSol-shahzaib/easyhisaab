import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, resetDatabase } from './app.js';

const valid = {
  businessName: 'Ali Traders',
  name: 'Shahzaib',
  email: 'owner@alitraders.pk',
  password: 'correct horse battery',
};

describe('POST /api/v1/signup (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  const signup = (body: object) =>
    request(app.getHttpServer()).post('/api/v1/signup').send(body);

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
  });
  beforeEach(() => resetDatabase(app));
  afterAll(() => app.close());

  it('creates the tenant and its owner', async () => {
    const res = await signup(valid).expect(201);
    expect(res.body.data).toEqual({
      accessToken: expect.any(String),
      expiresIn: 900,
      tenant: { id: expect.any(String), name: 'Ali Traders', currency: 'PKR' },
      user: {
        id: expect.any(String),
        email: 'owner@alitraders.pk',
        name: 'Shahzaib',
        role: 'owner',
      },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);

    const [user] = await db.query<
      { tenant_id: string; password_hash: string }[]
    >('select tenant_id, password_hash from users where id = $1', [
      res.body.data.user.id,
    ]);
    expect(user.tenant_id).toBe(res.body.data.tenant.id);
    expect(user.password_hash).toMatch(/^\$scrypt\$/);
  });

  it('stores the email trimmed and lowercased', async () => {
    const res = await signup({
      ...valid,
      email: '  Owner@AliTraders.PK ',
    }).expect(201);
    expect(res.body.data.user.email).toBe('owner@alitraders.pk');
  });

  it('uses the currency the client picks', async () => {
    const res = await signup({ ...valid, currency: 'USD' }).expect(201);
    expect(res.body.data.tenant.currency).toBe('USD');
  });

  it('rejects a currency that is not an ISO 4217 code', async () => {
    const res = await signup({ ...valid, currency: 'XYZ' }).expect(400);
    expect(res.body.error.details).toEqual([
      expect.objectContaining({ path: 'currency' }),
    ]);
  });

  it('rejects an invalid body with per-field details', async () => {
    const res = await signup({
      ...valid,
      email: 'nope',
      password: 'short',
    }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(
      res.body.error.details.map((d: { path: string }) => d.path).sort(),
    ).toEqual(['email', 'password']);
  });

  it('returns 409 EMAIL_TAKEN for a taken email in any case, and leaves no orphan tenant', async () => {
    await signup(valid).expect(201);
    const res = await signup({
      ...valid,
      businessName: 'Other',
      email: 'OWNER@alitraders.pk',
    }).expect(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    const [{ count }] = await db.query<{ count: string }[]>(
      'select count(*) from tenants',
    );
    expect(count).toBe('1');
  });

  it('lets a soft-deleted user email sign up again', async () => {
    const first = await signup(valid).expect(201);
    await db.query('update users set deleted_at = now() where id = $1', [
      first.body.data.user.id,
    ]);
    await signup(valid).expect(201);
  });

  it('is documented in Swagger with its 201 response', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    expect(res.body.paths['/api/v1/signup'].post.responses).toHaveProperty(
      '201',
    );
  });
});
