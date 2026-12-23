import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, resetDatabase } from './app.js';

const password = 'correct horse battery';

describe('invites (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let owner: string;

  const http = () => request(app.getHttpServer());
  const signup = async (email: string) => {
    const res = await http()
      .post('/api/v1/signup')
      .send({ businessName: email, name: 'Owner', email, password })
      .expect(201);
    return res.body.data.accessToken as string;
  };
  const invite = (token: string, email: string, role = 'staff') =>
    http()
      .post('/api/v1/invites')
      .auth(token, { type: 'bearer' })
      .send({ email, role });
  const list = (token: string) =>
    http().get('/api/v1/invites').auth(token, { type: 'bearer' });
  const cancel = (token: string, id: string) =>
    http().delete(`/api/v1/invites/${id}`).auth(token, { type: 'bearer' });
  const accept = (token: string, name = 'Bilal') =>
    http().post('/api/v1/invites/accept').send({ token, name, password });
  const login = async (email: string) => {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.data.accessToken as string;
  };
  /** Invites, accepts and logs in, returning the new user's access token. */
  const join = async (email: string, role: string) => {
    const invited = await invite(owner, email, role).expect(201);
    await accept(invited.body.data.token).expect(201);
    return login(email);
  };
  const expectInvalid = async (token: string) => {
    const res = await accept(token).expect(400);
    expect(res.body.error.code).toBe('INVITE_INVALID');
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
  });
  beforeEach(async () => {
    await resetDatabase(app);
    owner = await signup('owner@a.pk');
  });
  afterAll(() => app.close());

  it('invites someone, who joins the business with the invited role and can log in', async () => {
    const invited = await invite(owner, ' Bilal@A.pk ', 'manager').expect(201);
    const { token, ...shown } = invited.body.data;
    expect(shown).toEqual({
      id: expect.any(String),
      email: 'bilal@a.pk',
      role: 'manager',
      expiresAt: expect.any(String),
    });
    const days = (Date.parse(shown.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(7, 1);
    expect((await list(owner).expect(200)).body.data).toEqual([shown]);

    const accepted = await accept(token).expect(201);
    expect(accepted.body.data).toEqual({
      id: expect.any(String),
      email: 'bilal@a.pk',
      name: 'Bilal',
      role: 'manager',
    });
    // Accepting does not sign anyone in, so it leaves a login in the same browser alone.
    expect(accepted.headers['set-cookie']).toBeUndefined();

    const me = (accessToken: string) =>
      http().get('/api/v1/auth/me').auth(accessToken, { type: 'bearer' });
    const mine = await me(await login('bilal@a.pk')).expect(200);
    const owners = await me(owner).expect(200);
    expect(mine.body.data.tenant).toEqual(owners.body.data.tenant);
    expect((await list(owner).expect(200)).body.data).toEqual([]);
  });

  it('never stores the token', async () => {
    const { token } = (await invite(owner, 'x@a.pk').expect(201)).body.data;
    const rows = await db.query<object[]>('select * from invites');
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('lets a manager invite and cancel staff, but not managers', async () => {
    const manager = await join('manager@a.pk', 'manager');
    const staff = await invite(manager, 'staff@a.pk').expect(201);
    await cancel(manager, staff.body.data.id).expect(204);

    const res = await invite(manager, 'other@a.pk', 'manager').expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    const other = await invite(owner, 'other@a.pk', 'manager').expect(201);
    await cancel(manager, other.body.data.id).expect(403);
  });

  it('does not let a manager replace a manager invite with a staff one', async () => {
    const manager = await join('manager@a.pk', 'manager');
    const invited = await invite(owner, 'other@a.pk', 'manager').expect(201);
    await invite(manager, 'other@a.pk', 'staff').expect(403);
    await accept(invited.body.data.token).expect(201);
  });

  it('keeps staff out of every invite route', async () => {
    const staff = await join('staff@a.pk', 'staff');
    const { id } = (await invite(owner, 'x@a.pk').expect(201)).body.data;
    await list(staff).expect(403);
    await invite(staff, 'y@a.pk').expect(403);
    await cancel(staff, id).expect(403);
  });

  it('needs a token', async () => {
    const res = await http().get('/api/v1/invites').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects an owner role, a bad email and an id that is not a UUID', async () => {
    const res = await invite(owner, 'nope', 'owner').expect(400);
    expect(
      res.body.error.details.map((d: { path: string }) => d.path).sort(),
    ).toEqual(['email', 'role']);
    await cancel(owner, 'nope').expect(400);
  });

  it('hides another business’s invites', async () => {
    const other = await signup('owner@b.pk');
    const { id, token } = (await invite(owner, 'x@a.pk').expect(201)).body.data;
    expect((await list(other).expect(200)).body.data).toEqual([]);
    const res = await cancel(other, id).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    // Both businesses may invite the same person; neither replaces the other's invite.
    await invite(other, 'x@a.pk').expect(201);
    await accept(token).expect(201);
  });

  it('replaces a pending invite when the same email is invited again', async () => {
    const first = await invite(owner, 'x@a.pk', 'staff').expect(201);
    const second = await invite(owner, 'x@a.pk', 'manager').expect(201);
    expect((await list(owner).expect(200)).body.data).toHaveLength(1);
    await expectInvalid(first.body.data.token);
    const res = await accept(second.body.data.token).expect(201);
    expect(res.body.data.role).toBe('manager');
  });

  it('refuses an unknown, used, cancelled or expired invite', async () => {
    await expectInvalid('unknown');

    const used = (await invite(owner, 'used@a.pk').expect(201)).body.data;
    await accept(used.token).expect(201);
    await expectInvalid(used.token);
    await cancel(owner, used.id).expect(404);

    const cancelled = (await invite(owner, 'c@a.pk').expect(201)).body.data;
    await cancel(owner, cancelled.id).expect(204);
    await expectInvalid(cancelled.token);

    const expired = (await invite(owner, 'e@a.pk').expect(201)).body.data;
    await db.query('update invites set expires_at = now() where id = $1', [
      expired.id,
    ]);
    await expectInvalid(expired.token);
    expect((await list(owner).expect(200)).body.data).toEqual([]);
    await invite(owner, 'e@a.pk').expect(201);
  });

  it('creates one account when an invite is accepted twice at once', async () => {
    const { token } = (await invite(owner, 'x@a.pk').expect(201)).body.data;
    const results = await Promise.all([accept(token), accept(token)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
  });

  it('returns 409 EMAIL_TAKEN when the email already has an account', async () => {
    await signup('owner@b.pk');
    const res = await invite(owner, 'owner@b.pk').expect(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');

    // Signed up on their own after being invited: the invite is left unused.
    const { token } = (await invite(owner, 'x@a.pk').expect(201)).body.data;
    await signup('x@a.pk');
    const taken = await accept(token).expect(409);
    expect(taken.body.error.code).toBe('EMAIL_TAKEN');
    expect((await list(owner).expect(200)).body.data).toHaveLength(1);
  });

  it('is documented in Swagger', async () => {
    const res = await http().get('/api/docs-json').expect(200);
    const { schema } =
      res.body.paths['/api/v1/invites'].post.responses['201'].content[
        'application/json'
      ];
    expect(JSON.stringify(schema)).toContain('expiresAt');
  });
});
