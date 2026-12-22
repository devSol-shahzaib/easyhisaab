import { randomUUID } from 'node:crypto';
import type { RefreshTokenStore } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { PostgresRefreshTokenStore } from '../src/core/auth/refresh-token.store.js';
import { createTestApp, resetDatabase } from './app.js';

const owner = {
  businessName: 'Ali Traders',
  name: 'Shahzaib',
  email: 'owner@alitraders.pk',
  password: 'correct horse battery',
};

describe('refresh and logout (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let signedUp: request.Response;

  const post = (path: string, cookie?: string) => {
    const req = request(app.getHttpServer()).post(`/api/v1/${path}`);
    return cookie ? req.set('cookie', cookie) : req;
  };
  const refresh = (cookie?: string) => post('auth/refresh', cookie);
  const login = () =>
    post('auth/login').send({ email: owner.email, password: owner.password });
  const me = (token: string) =>
    request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${token}`);

  const setCookie = (res: request.Response) =>
    (res.headers['set-cookie'] as unknown as string[])[0];
  /** What a browser sends back: `name=value` without the attributes. */
  const cookieOf = (res: request.Response) => setCookie(res).split(';')[0];
  const expectRefused = async (cookie?: string) => {
    const res = await refresh(cookie).expect(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
  });
  beforeEach(async () => {
    await resetDatabase(app);
    signedUp = await post('signup').send(owner).expect(201);
  });
  afterAll(() => app.close());

  it('sets an httpOnly cookie at signup and login, and keeps the token out of the body', async () => {
    for (const res of [signedUp, await login().expect(200)]) {
      expect(setCookie(res)).toMatch(/^refresh_token=[\w-]{43};/);
      expect(setCookie(res)).toMatch(/Max-Age=2592000;/);
      expect(setCookie(res)).toMatch(/Path=\/api\/v1\/auth;/);
      expect(setCookie(res)).toMatch(/HttpOnly; SameSite=Strict$/);
      expect(res.body.data).not.toHaveProperty('refreshToken');
    }
  });

  it('stores only a hash of the token', async () => {
    const token = cookieOf(signedUp).split('=')[1];
    const rows = await db.query<object[]>('select * from refresh_tokens');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('exchanges the cookie for a working access token and a new cookie', async () => {
    const res = await refresh(cookieOf(signedUp)).expect(200);
    expect(res.body.data).toEqual({
      accessToken: expect.any(String),
      expiresIn: 900,
    });
    expect(cookieOf(res)).not.toBe(cookieOf(signedUp));
    await me(res.body.data.accessToken).expect(200);
    await refresh(cookieOf(res)).expect(200);
  });

  it('ends the login when a used token comes back, but not other logins', async () => {
    const other = await login().expect(200);
    const next = await refresh(cookieOf(signedUp)).expect(200);
    await expectRefused(cookieOf(signedUp));
    await expectRefused(cookieOf(next));
    await refresh(cookieOf(other)).expect(200);
  });

  it('refuses a missing, unknown or malformed cookie', async () => {
    for (const cookie of [
      undefined,
      `refresh_token=${'A'.repeat(43)}`,
      'refresh_token=nope',
      'refresh_token=j:{"a":1}',
    ]) {
      await expectRefused(cookie);
    }
  });

  it('refuses an expired token', async () => {
    await db.query('update refresh_tokens set expires_at = now()');
    await expectRefused(cookieOf(signedUp));
  });

  it('refuses a login past its 90 days, and deletes it at the next one', async () => {
    await db.query('update refresh_token_families set expires_at = now()');
    await expectRefused(cookieOf(signedUp));
    await login().expect(200);
    const count = (table: string) =>
      db.query(`select count(*)::int as n from ${table}`);
    expect(await count('refresh_token_families')).toEqual([{ n: 1 }]);
    expect(await count('refresh_tokens')).toEqual([{ n: 1 }]);
  });

  it('refuses a deleted user', async () => {
    await db.query('update users set deleted_at = now()');
    await expectRefused(cookieOf(signedUp));
  });

  it('logs out this login only and clears the cookie', async () => {
    const other = await login().expect(200);
    const res = await post('auth/logout', cookieOf(signedUp)).expect(204);
    expect(setCookie(res)).toMatch(
      /^refresh_token=; Path=\/api\/v1\/auth; Expires=Thu, 01 Jan 1970/,
    );
    await expectRefused(cookieOf(signedUp));
    await refresh(cookieOf(other)).expect(200);
  });

  it('logs out without a cookie too', async () => {
    await post('auth/logout').expect(204);
  });

  // The package's own checks for a store, including parallel use of one token.
  describe('store contract', () => {
    const cases = authenticationStoreContract(
      () => ({ refreshTokens: storeForContract() }),
      { contracts: ['refreshTokens'], concurrent: true },
    );
    it.each(cases)('$name', (testCase) => testCase.run());

    /** The contract makes up user ids like `user-<uuid>`; our table needs a real user behind each. */
    function storeForContract(): RefreshTokenStore {
      const store = app.get(PostgresRefreshTokenStore);
      const toUuid = (userId: string) => userId.replace('user-', '');
      return {
        getRefreshToken: async (id) => {
          const record = await store.getRefreshToken(id);
          return record && { ...record, userId: `user-${record.userId}` };
        },
        saveRefreshToken: async (record) => {
          const userId = toUuid(record.userId);
          await db.query(
            `insert into users (id, tenant_id, email, name, role, password_hash)
             values ($1, $2, $3, 'X', 'staff', 'x') on conflict (id) do nothing`,
            [userId, signedUp.body.data.tenant.id, `${randomUUID()}@a.com`],
          );
          await store.saveRefreshToken({ ...record, userId });
        },
        markRefreshTokenUsed: (id, at) => store.markRefreshTokenUsed(id, at),
        revokeRefreshTokenFamily: (id) => store.revokeRefreshTokenFamily(id),
        isRefreshTokenFamilyRevoked: (id) =>
          store.isRefreshTokenFamilyRevoked(id),
        revokeUserRefreshTokens: (userId) =>
          store.revokeUserRefreshTokens(toUuid(userId)),
      };
    }
  });
});
