import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, resetDatabase } from './app.js';

const password = 'correct horse battery';
const ali = {
  name: 'Ali Traders',
  phone: '0300-1234567',
  email: 'ali@traders.pk',
  address: 'Shah Alam Market, Lahore',
  notes: 'Delivers on Mondays',
};

interface Supplier {
  id: string;
  name: string;
}

describe('suppliers (e2e)', () => {
  let app: NestExpressApplication;
  let owner: string;
  let manager: string;
  let staff: string;

  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    as = owner,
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
    const invited = await send('post', '/invites').send({ email, role });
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

  const create = (body: object, as = owner) =>
    send('post', '/suppliers', as).send(body);
  const add = async (body: object = {}, as = owner) =>
    (await create({ ...ali, ...body }, as).expect(201)).body.data as Supplier;
  const patch = (id: string, body: object, as = owner) =>
    send('patch', `/suppliers/${id}`, as).send(body);
  const list = async (query: object = {}, as = owner) =>
    (await send('get', '/suppliers', as).query(query).expect(200)).body as {
      data: Supplier[];
      meta: { nextCursor: string | null };
    };
  const names = async (query: object = {}, as = owner) =>
    (await list(query, as)).data.map((s) => s.name);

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

  it('lets the owner and managers add, read, change and delete', async () => {
    for (const as of [owner, manager]) {
      const { id } = await add({}, as);
      const read = await send('get', `/suppliers/${id}`, as).expect(200);
      expect(read.body.data).toEqual({ ...ali, id });

      const change = { name: 'Ali & Sons', phone: null, notes: null };
      const changed = await patch(id, change, as).expect(200);
      expect(changed.body.data).toEqual({ ...ali, ...change, id });

      await send('delete', `/suppliers/${id}`, as).expect(204);
      expect(await names({}, as)).toEqual([]);
      await send('get', `/suppliers/${id}`, as).expect(404);
      await patch(id, change, as).expect(404);
      await send('delete', `/suppliers/${id}`, as).expect(404);
    }
  });

  it('needs only a name', async () => {
    const res = await create({ name: 'Bilal' }).expect(201);
    expect(res.body.data).toEqual({
      id: expect.any(String),
      name: 'Bilal',
      phone: null,
      email: null,
      address: null,
      notes: null,
    });
  });

  it('hides suppliers from staff and from people without a token', async () => {
    const { id } = await add();
    const attempts = (as: string) => [
      send('get', '/suppliers', as),
      send('get', `/suppliers/${id}`, as),
      create({ name: 'x' }, as),
      patch(id, { name: 'x' }, as),
      send('delete', `/suppliers/${id}`, as),
    ];
    for (const attempt of attempts(staff)) await attempt.expect(403);
    for (const attempt of attempts('no-token')) await attempt.expect(401);
    expect(await names()).toEqual(['Ali Traders']);
  });

  it('refuses a taken name in any case, until its supplier is deleted', async () => {
    const { id } = await add();
    const res = await create({ name: 'ALI TRADERS' }).expect(409);
    expect(res.body.error.code).toBe('SUPPLIER_NAME_TAKEN');

    const bilal = await add({ name: 'Bilal' });
    const renamed = await patch(bilal.id, { name: 'ali traders' }).expect(409);
    expect(renamed.body.error.code).toBe('SUPPLIER_NAME_TAKEN');
    await patch(id, { name: 'ALI Traders' }).expect(200);

    await send('delete', `/suppliers/${id}`).expect(204);
    await patch(bilal.id, { name: 'ali traders' }).expect(200);
  });

  it.each([
    [{ name: ' ' }, 'name'],
    [{ phone: 'call Ali' }, 'phone'],
    [{ email: 'ali' }, 'email'],
    [{ address: '' }, 'address'],
    [{ notes: 'x'.repeat(1001) }, 'notes'],
  ])('refuses %j', async (body, path) => {
    const res = await create({ ...ali, ...body }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details[0].path).toBe(path);
  });

  it('refuses a change without any field, or without a name', async () => {
    const { id } = await add();
    await patch(id, {}).expect(400);
    await patch(id, { name: null }).expect(400);
  });

  it('accepts mobile, landline and foreign numbers', async () => {
    const phones = ['+92 300 1234567', '(042) 3576-1234', '0044 20 7946 0958'];
    for (const [i, phone] of phones.entries())
      await add({ name: `S${i}`, phone });
  });

  it('searches part of the name or phone number', async () => {
    await add();
    await add({ name: 'Bilal 100%', phone: '042 111' });
    await add({ name: 'Zain', phone: null });
    expect(await names()).toEqual(['Ali Traders', 'Bilal 100%', 'Zain']);
    expect(await names({ search: 'TRADE' })).toEqual(['Ali Traders']);
    expect(await names({ search: '0300-123' })).toEqual(['Ali Traders']);
    expect(await names({ search: '%' })).toEqual(['Bilal 100%']);
    expect(await names({ search: 'nobody' })).toEqual([]);
  });

  it('pages a search that matches by name or phone', async () => {
    for (const [name, phone] of [
      ['a 11', '000'],
      ['B', '0110'],
      ['c 11', '0110'],
      ['d', '000'],
      ['E 11', '000'],
    ])
      await add({ name, phone });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await list({
        search: '11',
        limit: 2,
        ...(cursor && { cursor }),
      });
      seen.push(...page.data.map((s) => s.name));
      cursor = page.meta.nextCursor;
    } while (cursor && ++pages < 10);
    expect(seen).toEqual(['a 11', 'B', 'c 11', 'E 11']);
  });

  it('adds one supplier when a create is retried with its key', async () => {
    const retry = () => create(ali).set('Idempotency-Key', 'k1').expect(201);
    const first = await retry();
    expect((await retry()).body).toEqual(first.body);
    expect(await names()).toEqual(['Ali Traders']);
  });

  it('hides another business’s suppliers', async () => {
    const { id } = await add();
    const other = await signup('owner@b.pk');
    expect(await names({}, other)).toEqual([]);
    expect(await names({ search: 'ali' }, other)).toEqual([]);
    await send('get', `/suppliers/${id}`, other).expect(404);
    await patch(id, { name: 'x' }, other).expect(404);
    await send('delete', `/suppliers/${id}`, other).expect(404);
    await add({}, other);
    expect(await names()).toEqual(['Ali Traders']);
  });

  it('records changes in the audit log', async () => {
    const { id } = await add();
    await patch(id, { phone: '042 111' }).expect(200);
    const res = await send('get', `/audit-logs?entityId=${id}`).expect(200);
    expect(res.body.data[0]).toMatchObject({
      action: 'updated',
      entity: 'Supplier',
      changes: { phone: { from: ali.phone, to: '042 111' } },
    });
  });
});
