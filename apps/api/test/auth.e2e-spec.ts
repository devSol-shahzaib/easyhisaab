import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, resetDatabase } from './app.js';

const owner = {
  businessName: 'Ali Traders',
  name: 'Shahzaib',
  email: 'owner@alitraders.pk',
  password: 'correct horse battery',
};

describe('auth (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let signedUp: {
    accessToken: string;
    user: { id: string };
    tenant: { id: string };
  };

  const login = (body: object) =>
    request(app.getHttpServer()).post('/api/v1/auth/login').send(body);
  const me = (token?: string) => {
    const req = request(app.getHttpServer()).get('/api/v1/auth/me');
    return token ? req.set('authorization', `Bearer ${token}`) : req;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
  });
  beforeEach(async () => {
    await resetDatabase(app);
    const res = await request(app.getHttpServer())
      .post('/api/v1/signup')
      .send(owner)
      .expect(201);
    signedUp = res.body.data;
  });
  afterAll(() => app.close());

  it('logs in and returns a token that works', async () => {
    const res = await login({
      email: ' OWNER@alitraders.pk ',
      password: owner.password,
    }).expect(200);
    expect(res.body.data).toEqual({
      accessToken: expect.any(String),
      expiresIn: 900,
      user: {
        id: signedUp.user.id,
        email: owner.email,
        name: 'Shahzaib',
        role: 'owner',
      },
    });

    const profile = await me(res.body.data.accessToken).expect(200);
    expect(profile.body.data).toEqual({
      user: res.body.data.user,
      tenant: {
        id: signedUp.tenant.id,
        name: 'Ali Traders',
        currency: 'PKR',
      },
    });
  });

  it('signs the owner in at signup', async () => {
    await me(signedUp.accessToken).expect(200);
  });

  it.each(['known@alitraders.pk', 'unknown@alitraders.pk'])(
    'refuses %s after 10 failed logins, even with the right password',
    async (email) => {
      if (email.startsWith('known'))
        await request(app.getHttpServer())
          .post('/api/v1/signup')
          .send({ ...owner, email })
          .expect(201);

      // All at once: none may slip past the count while another is being checked.
      const guesses = await Promise.all(
        Array.from({ length: 12 }, () => login({ email, password: 'nope' })),
      );
      expect(guesses.filter((res) => res.status === 401)).toHaveLength(10);

      const res = await login({
        email: email.toUpperCase(),
        password: owner.password,
      }).expect(429);
      expect(res.body.error).toEqual({
        code: 'TOO_MANY_LOGINS',
        message: 'Too many failed logins for this email, try again later',
        details: { retryAfterSeconds: expect.any(Number) },
      });
      await login({ email: owner.email, password: owner.password }).expect(200);
    },
  );

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await login({ email: owner.email, password: 'nope' });
    const unknown = await login({ email: 'x@example.com', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('rejects an invalid login body', async () => {
    const res = await login({ email: 'nope' }).expect(400);
    expect(
      res.body.error.details.map((d: { path: string }) => d.path).sort(),
    ).toEqual(['email', 'password']);
  });

  it('rejects a missing, malformed or altered token with UNAUTHENTICATED', async () => {
    const [header, payload] = signedUp.accessToken.split('.');
    const forged = `${header}.${payload}.${'A'.repeat(43)}`;
    for (const token of [undefined, 'garbage', forged]) {
      const res = await me(token).expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('locks a deleted user out at once, token and login', async () => {
    await db.query('update users set deleted_at = now() where id = $1', [
      signedUp.user.id,
    ]);
    await me(signedUp.accessToken).expect(401);
    await login({ email: owner.email, password: owner.password }).expect(401);
  });

  it('rejects a valid token for a user that does not exist', async () => {
    await db.query('delete from users where id = $1', [signedUp.user.id]);
    await me(signedUp.accessToken).expect(401);
  });
});
