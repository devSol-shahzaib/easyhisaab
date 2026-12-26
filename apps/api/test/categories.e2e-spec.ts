import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, resetDatabase } from './app.js';

const password = 'correct horse battery';

describe('categories (e2e)', () => {
  let app: NestExpressApplication;
  let owner: string;
  let manager: string;
  let staff: string;

  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    as: string,
  ) => {
    const http = request(app.getHttpServer());
    return http[method](`/api/v1${path}`).auth(as, { type: 'bearer' });
  };
  const signup = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signup')
      .send({ businessName: email, name: 'Owner', email, password })
      .expect(201);
    return res.body.data.accessToken as string;
  };
  const join = async (email: string, role: string) => {
    const invited = await send('post', '/invites', owner).send({ email, role });
    await request(app.getHttpServer())
      .post('/api/v1/invites/accept')
      .send({ token: invited.body.data.token, name: role, password })
      .expect(201);
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.data.accessToken as string;
  };

  const create = (as: string, body: object) =>
    send('post', '/categories', as).send(body);
  const add = async (name: string, as = owner) =>
    (await create(as, { name }).expect(201)).body.data.id as string;
  const names = async (as = owner) =>
    (
      (await send('get', '/categories', as).expect(200)).body.data as {
        name: string;
      }[]
    ).map((c) => c.name);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    owner = await signup('owner@a.pk');
    manager = await join('manager@a.pk', 'manager');
    staff = await join('staff@a.pk', 'staff');
  });
  afterAll(() => app.close());

  it('lets the owner and managers add, rename and delete', async () => {
    for (const as of [owner, manager]) {
      const res = await create(as, { name: '  Drinks ' }).expect(201);
      const { id } = res.body.data;
      expect(res.body.data).toEqual({ id: expect.any(String), name: 'Drinks' });

      const renamed = await send('patch', `/categories/${id}`, as)
        .send({ name: 'Cold drinks' })
        .expect(200);
      expect(renamed.body.data).toEqual({ id, name: 'Cold drinks' });

      await send('delete', `/categories/${id}`, as).expect(204);
      expect(await names()).toEqual([]);
      await send('delete', `/categories/${id}`, as).expect(404);
    }
  });

  it('lets staff see categories but not change them', async () => {
    const id = await add('Drinks');
    expect(await names(staff)).toEqual(['Drinks']);
    await create(staff, { name: 'Snacks' }).expect(403);
    await send('patch', `/categories/${id}`, staff)
      .send({ name: 'x' })
      .expect(403);
    await send('delete', `/categories/${id}`, staff).expect(403);
  });

  it('needs a token', async () => {
    await request(app.getHttpServer()).get('/api/v1/categories').expect(401);
  });

  it('refuses a name already in use, whatever its case', async () => {
    const drinks = await add('Drinks');
    const snacks = await add('Snacks');
    const taken = {
      code: 'CATEGORY_NAME_TAKEN',
      message: 'A category with this name already exists',
    };
    const created = await create(owner, { name: 'DRINKS' }).expect(409);
    expect(created.body.error).toEqual(taken);
    const renamed = await send('patch', `/categories/${snacks}`, owner)
      .send({ name: 'drinks' })
      .expect(409);
    expect(renamed.body.error).toEqual(taken);

    // Changing only the case of its own name is fine.
    await send('patch', `/categories/${drinks}`, owner)
      .send({ name: 'DRINKS' })
      .expect(200);
    expect(await names()).toEqual(['DRINKS', 'Snacks']);
  });

  it('frees the name of a deleted category', async () => {
    await send('delete', `/categories/${await add('Drinks')}`, owner);
    await add('Drinks');
  });

  it('keeps an id sent by the client, and never overwrites one', async () => {
    const id = '01a2ac22-1afc-7ec9-a189-7876994c9686';
    const res = await create(owner, { id, name: 'Drinks' }).expect(201);
    expect(res.body.data.id).toBe(id);
    const again = await create(owner, { id, name: 'Snacks' }).expect(409);
    expect(again.body.error.code).toBe('ALREADY_EXISTS');
    expect(await names()).toEqual(['Drinks']);
  });

  it('pages by name, ignoring case', async () => {
    for (const name of ['milk', 'Bread', 'apples', 'مشروبات', 'Cheese'])
      await add(name);
    const seen: string[][] = [];
    let cursor: string | undefined;
    do {
      const res = await send('get', '/categories', staff)
        .query({ limit: 2, ...(cursor && { cursor }) })
        .expect(200);
      seen.push(res.body.data.map((c: { name: string }) => c.name));
      cursor = res.body.meta.nextCursor;
    } while (cursor && seen.length < 10);
    expect(seen).toEqual([
      ['apples', 'Bread'],
      ['Cheese', 'milk'],
      ['مشروبات'],
    ]);
  });

  it('hides another business’s categories', async () => {
    const id = await add('Drinks');
    await add('Snacks');
    const page = await send('get', '/categories?limit=1', owner);
    const other = await signup('owner@b.pk');

    const cursor = page.body.meta.nextCursor as string;
    const res = await send('get', '/categories', other).query({ cursor });
    expect(res.body).toEqual({ data: [], meta: { nextCursor: null } });
    await send('patch', `/categories/${id}`, other)
      .send({ name: 'x' })
      .expect(404);
    await send('delete', `/categories/${id}`, other).expect(404);
    await add('Drinks', other);
    expect(await names()).toEqual(['Drinks', 'Snacks']);
  });

  it('records changes in the audit log', async () => {
    const id = await add('Drinks');
    const res = await send('get', `/audit-logs?entityId=${id}`, owner);
    expect(res.body.data).toMatchObject([
      {
        action: 'created',
        entity: 'Category',
        changes: { name: { from: null, to: 'Drinks' } },
      },
    ]);
  });

  it.each([
    '01a2ac22-1afc-7ec9-a189-7876994c9686',
    'nope',
    Buffer.from('["Milk"]').toString('base64url'),
    Buffer.from('["Milk","nope"]').toString('base64url'),
  ])('rejects the cursor %s', async (cursor) => {
    const res = await send('get', '/categories', owner)
      .query({ cursor })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it.each([{}, { name: '  ' }, { name: 'x'.repeat(101) }])(
    'rejects the body %j',
    async (body) => {
      const res = await create(owner, body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    },
  );
});
