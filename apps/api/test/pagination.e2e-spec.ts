import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, resetDatabase } from './app.js';

interface Body {
  data: { id: string; email: string; action: string }[];
  meta: { nextCursor: string | null };
}

describe('pagination (e2e)', () => {
  let app: NestExpressApplication;
  let token: string;
  const emails = ['1@a.pk', '2@a.pk', '3@a.pk', '4@a.pk', '5@a.pk'];

  const signup = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signup')
      .send({
        businessName: 'A',
        name: 'Owner',
        email,
        password: 'password123',
      })
      .expect(201);
    return res.body.data.accessToken as string;
  };
  const invite = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/invites')
      .auth(token, { type: 'bearer' })
      .send({ email, role: 'staff' })
      .expect(201);
    return res.body.data.token as string;
  };
  const get = (path: string, query: object = {}, as = token) =>
    request(app.getHttpServer())
      .get(`/api/v1/${path}`)
      .query(query)
      .auth(as, { type: 'bearer' });
  const page = async (path: string, query: object = {}, as = token) =>
    (await get(path, query, as).expect(200)).body as Body;
  /** Follows nextCursor to the end and returns every page. */
  const walk = async (path: string, query: object) => {
    const pages: Body['data'][] = [];
    let cursor: string | null | undefined;
    do {
      const body = await page(path, { ...query, ...(cursor && { cursor }) });
      pages.push(body.data);
      cursor = body.meta.nextCursor;
    } while (cursor && pages.length < 10);
    return pages;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    token = await signup('owner@a.pk');
    for (const email of emails) await invite(email);
  });
  afterAll(() => app.close());

  it('returns everything on one page by default', async () => {
    const body = await page('invites');
    expect(body.data).toHaveLength(5);
    expect(body.meta).toEqual({ nextCursor: null });
  });

  it('walks newest first without repeating or skipping a row', async () => {
    const pages = await walk('invites', { limit: 2 });
    expect(pages.map((p) => p.length)).toEqual([2, 2, 1]);
    expect(pages.flat().map((i) => i.email)).toEqual([...emails].reverse());
  });

  it('has no next page when the last one is exactly full', async () => {
    const body = await page('invites', { limit: 5 });
    expect(body.data).toHaveLength(5);
    expect(body.meta.nextCursor).toBeNull();
  });

  it('is not disturbed by rows added while reading', async () => {
    const first = await page('invites', { limit: 2 });
    await invite('late@a.pk');
    const second = await page('invites', {
      limit: 2,
      cursor: first.meta.nextCursor,
    });
    expect(second.data.map((i) => i.email)).toEqual(['3@a.pk', '2@a.pk']);
  });

  it('walks oldest first for users', async () => {
    const joining = await invite('staff@a.pk');
    await request(app.getHttpServer())
      .post('/api/v1/invites/accept')
      .send({ token: joining, name: 'Staff', password: 'password123' })
      .expect(201);
    const pages = await walk('users', { limit: 1 });
    expect(pages.map((p) => p.map((u) => u.email))).toEqual([
      ['owner@a.pk'],
      ['staff@a.pk'],
    ]);
  });

  it('keeps filters on every page of the audit log', async () => {
    const all = (await page('audit-logs', { entity: 'Invite' })).data;
    expect(all.length).toBeGreaterThan(4);
    const pages = await walk('audit-logs', { entity: 'Invite', limit: 3 });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat()).toEqual(all);
  });

  it('shows nothing of another business, even with its cursor', async () => {
    const { meta } = await page('invites', { limit: 1 });
    const other = await signup('owner@b.pk');
    const body = await page('invites', { cursor: meta.nextCursor }, other);
    expect(body).toEqual({ data: [], meta: { nextCursor: null } });
  });

  it.each([
    { cursor: 'nope' },
    { limit: 0 },
    { limit: 101 },
    { limit: 'many' },
  ])('rejects %j', async (query) => {
    const res = await get('users', query).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});
