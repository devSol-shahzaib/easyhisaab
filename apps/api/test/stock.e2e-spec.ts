import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, resetDatabase, whileHeld } from './app.js';

const password = 'correct horse battery';

interface Movement {
  id: string;
  batchId: string;
  product: { id: string; name: string };
  quantity: number;
}

describe('stock movements (e2e)', () => {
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

  const product = async (name: string, unit = 'piece', as = owner) => {
    const body = { name, sku: name, unit, costPrice: 100, salePrice: 150 };
    const res = await send('post', '/products', as).send(body).expect(201);
    return res.body.data.id as string;
  };
  const supplier = async (name: string, as = owner) =>
    (await send('post', '/suppliers', as).send({ name }).expect(201)).body.data
      .id as string;
  const record = (body: object, as = owner) =>
    send('post', '/stock-movements', as).send(body);
  const sell = (productId: string, quantity: number, as = owner) =>
    record({ type: 'sale', lines: [{ productId, quantity }] }, as);
  const buy = (productId: string, quantity: number, as = owner) =>
    record(
      { type: 'purchase', lines: [{ productId, quantity, unitPrice: 90 }] },
      as,
    );
  const history = async (query: object = {}, as = owner) =>
    (await send('get', '/stock-movements', as).query(query).expect(200))
      .body as { data: Movement[]; meta: { nextCursor: string | null } };
  const stock = async (productId: string) =>
    (await history({ productId })).data.reduce((sum, m) => sum + m.quantity, 0);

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

  it('records a delivery of several products together', async () => {
    const [cola, rice] = [await product('Cola'), await product('Rice', 'kg')];
    const supplierId = await supplier('Ali Traders');
    const res = await record(
      {
        type: 'purchase',
        supplierId,
        note: 'Invoice 12',
        lines: [
          { productId: rice, quantity: 12.345, unitPrice: 25000 },
          { productId: cola, quantity: 24, unitPrice: 90 },
        ],
      },
      manager,
    ).expect(201);

    const shared = {
      id: expect.any(String),
      batchId: res.body.data[0].batchId,
      type: 'purchase',
      supplier: { id: supplierId, name: 'Ali Traders' },
      note: 'Invoice 12',
      user: { id: expect.any(String), name: 'manager' },
      createdAt: expect.any(String),
    };
    expect(res.body.data).toEqual([
      {
        ...shared,
        product: { id: rice, name: 'Rice' },
        quantity: 12.345,
        unitPrice: 25000,
      },
      {
        ...shared,
        product: { id: cola, name: 'Cola' },
        quantity: 24,
        unitPrice: 90,
      },
    ]);
    expect((await history()).data).toEqual([...res.body.data].reverse());
  });

  it('moves stock the right way for each type', async () => {
    const productId = await product('Cola');
    const move = async (type: string, quantity: number, extra = {}) => {
      const lines = [{ productId, quantity }];
      await record({ type, lines, ...extra }).expect(201);
      return stock(productId);
    };
    await buy(productId, 10).expect(201);
    expect(await move('sale', 3)).toBe(7);
    expect(await move('customer_return', 1)).toBe(8);
    expect(await move('supplier_return', 2)).toBe(6);
    expect(await move('adjustment', -4, { note: 'Broken' })).toBe(2);
    expect(await move('adjustment', 5, { note: 'Found more' })).toBe(7);
  });

  it('saves the sale price of the moment', async () => {
    const productId = await product('Cola');
    await buy(productId, 5).expect(201);
    const sold = await sell(productId, 1).expect(201);
    expect(sold.body.data[0]).toMatchObject({ quantity: -1, unitPrice: 150 });

    await send('patch', `/products/${productId}`).send({ salePrice: 200 });
    const { data } = await history({ type: 'sale' });
    expect(data).toEqual(sold.body.data);
  });

  it('never takes stock below zero, and saves nothing when one line is short', async () => {
    const [cola, tea] = [await product('Cola'), await product('Tea')];
    await buy(cola, 5).expect(201);
    const lines = [
      { productId: cola, quantity: 5 },
      { productId: tea, quantity: 1 },
    ];
    const res = await record({ type: 'sale', lines }).expect(409);
    expect(res.body.error).toMatchObject({
      code: 'STOCK_INSUFFICIENT',
      details: [{ productId: tea, name: 'Tea', available: 0, requested: 1 }],
    });
    await record({
      type: 'adjustment',
      note: 'x',
      lines: [{ productId: cola, quantity: -6 }],
    }).expect(409);
    expect(await stock(cola)).toBe(5);

    await sell(cola, 5).expect(201);
    expect(await stock(cola)).toBe(0);
  });

  it('counts fractions exactly', async () => {
    const rice = await product('Rice', 'kg');
    for (const quantity of [0.1, 0.2]) await buy(rice, quantity).expect(201);
    await sell(rice, 0.301).expect(409);
    await sell(rice, 0.3).expect(201);
    await sell(rice, 0.001).expect(409);
  });

  it('sells the last item once when several tills try at the same moment', async () => {
    const productId = await product('Cola');
    await buy(productId, 1).expect(201);
    const results = await whileHeld(
      app,
      { table: 'products', id: productId },
      () => Array.from({ length: 8 }, () => sell(productId, 1, staff)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, ...Array<number>(7).fill(409)]);
    expect(await stock(productId)).toBe(0);
  });

  it('handles the same products in opposite order at the same moment', async () => {
    const [a, b] = [await product('A'), await product('B')];
    const both = (ids: string[]) => ids.map((id) => ({ productId: id }));
    const purchase = (ids: string[]) =>
      record({
        type: 'purchase',
        lines: both(ids).map((l) => ({ ...l, quantity: 1, unitPrice: 1 })),
      });
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => purchase(i % 2 ? [a, b] : [b, a])),
    );
    expect(results.map((r) => r.status)).toEqual(Array(10).fill(201));
    expect(await stock(a)).toBe(10);
  });

  it('lets staff record sales and customer returns only', async () => {
    const productId = await product('Cola');
    await buy(productId, 5, staff).expect(403);
    await buy(productId, 5, manager).expect(201);
    await sell(productId, 1, staff).expect(201);
    const lines = [{ productId, quantity: 1 }];
    await record({ type: 'customer_return', lines }, staff).expect(201);
    await record({ type: 'supplier_return', lines }, staff).expect(403);
    await record({ type: 'adjustment', note: 'x', lines }, staff).expect(403);
    await send('get', '/stock-movements', staff).expect(403);
    await send('get', '/stock-movements', 'no-token').expect(401);
    await sell(productId, 1, 'no-token').expect(401);
  });

  it('shows the stock on products, to staff too', async () => {
    const [cola, rice] = [await product('Cola'), await product('Rice', 'kg')];
    await product('Tea');
    await buy(cola, 5).expect(201);
    await sell(cola, 2).expect(201);
    await buy(rice, 0.1).expect(201);
    await buy(rice, 0.2).expect(201);

    const res = await send('get', '/products', staff).expect(200);
    expect(res.body.data).toMatchObject([
      { name: 'Cola', stock: 3 },
      { name: 'Rice', stock: 0.3 },
      { name: 'Tea', stock: 0 },
    ]);
    const one = await send('get', `/products/${cola}`, staff).expect(200);
    expect(one.body.data.stock).toBe(3);
    const changed = await send('patch', `/products/${cola}`)
      .send({ name: 'Cola 1L' })
      .expect(200);
    expect(changed.body.data.stock).toBe(3);
  });

  it('keeps a product until its stock is zero, and its history after that', async () => {
    const productId = await product('Cola');
    await buy(productId, 5).expect(201);
    const res = await send('delete', `/products/${productId}`).expect(409);
    expect(res.body.error.code).toBe('PRODUCT_HAS_STOCK');

    await sell(productId, 5).expect(201);
    await send('delete', `/products/${productId}`).expect(204);
    expect((await history({ productId })).data).toMatchObject([
      { quantity: -5, product: { name: 'Cola' } },
      { quantity: 5, product: { name: 'Cola' } },
    ]);
  });

  it('never deletes a product that gets stock at the same moment', async () => {
    const productId = await product('Cola');
    const [bought, deleted] = await whileHeld(
      app,
      { table: 'products', id: productId },
      () => [buy(productId, 5), send('delete', `/products/${productId}`)],
    );
    expect([
      [201, 409],
      [400, 204],
    ]).toContainEqual([bought.status, deleted.status]);
  });

  it('keeps the unit once a product has movements', async () => {
    const productId = await product('Cola');
    const change = (body: object) =>
      send('patch', `/products/${productId}`).send(body);
    await change({ unit: 'box' }).expect(200);
    await buy(productId, 5).expect(201);
    await sell(productId, 5).expect(201);
    const res = await change({ unit: 'kg' }).expect(409);
    expect(res.body.error.code).toBe('PRODUCT_UNIT_LOCKED');
    // A form that sends every field back still works.
    await change({ unit: 'box', salePrice: 200 }).expect(200);
  });

  it('refuses a body that does not fit its type', async () => {
    const productId = await product('Cola');
    const line = { productId, quantity: 1 };
    const supplierId = await supplier('Ali');
    for (const body of [
      { type: 'gift', lines: [line] },
      { type: 'sale', lines: [] },
      { type: 'sale', lines: [line, line] },
      { type: 'sale', lines: [{ ...line, quantity: 0 }] },
      { type: 'sale', lines: [{ ...line, quantity: -1 }] },
      { type: 'sale', lines: [{ ...line, quantity: 0.0001 }] },
      { type: 'sale', lines: [{ ...line, unitPrice: 1 }] },
      { type: 'sale', supplierId, lines: [line] },
      { type: 'purchase', lines: [line] },
      { type: 'adjustment', lines: [line] },
      { type: 'adjustment', note: 'x', lines: [{ ...line, quantity: 0 }] },
    ]) {
      const res = await record(body);
      expect([body, res.status]).toEqual([body, 400]);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    const half = await buy(productId, 1.5).expect(400);
    expect(half.body.error.code).toBe('QUANTITY_NOT_WHOLE');
    expect((await history()).data).toEqual([]);
  });

  it('refuses products and suppliers that are deleted or of another business', async () => {
    const other = await signup('owner@b.pk');
    const theirs = await product('Theirs', 'piece', other);
    const deleted = await product('Gone');
    await send('delete', `/products/${deleted}`).expect(204);
    for (const id of [theirs, deleted]) {
      const res = await buy(id, 1).expect(400);
      expect(res.body.error).toMatchObject({
        code: 'PRODUCT_NOT_FOUND',
        details: [{ productId: id }],
      });
    }
    const mine = await product('Mine');
    const res = await record({
      type: 'purchase',
      supplierId: await supplier('Theirs', other),
      lines: [{ productId: mine, quantity: 1, unitPrice: 1 }],
    }).expect(400);
    expect(res.body.error.code).toBe('SUPPLIER_NOT_FOUND');

    await buy(theirs, 3, other).expect(201);
    expect((await history()).data).toEqual([]);
    expect((await history({ productId: theirs })).data).toEqual([]);
  });

  it('filters and pages the history, and keeps the names of deleted suppliers', async () => {
    const [cola, tea] = [await product('Cola'), await product('Tea')];
    const supplierId = await supplier('Ali Traders');
    const lines = [{ productId: cola, quantity: 5, unitPrice: 1 }];
    await record({ type: 'purchase', supplierId, lines }).expect(201);
    await buy(tea, 5).expect(201);
    await sell(cola, 1).expect(201);
    await sell(cola, 2).expect(201);
    await send('delete', `/suppliers/${supplierId}`).expect(204);

    const quantities = async (query: object) =>
      (await history(query)).data.map((m) => m.quantity);
    expect(await quantities({ productId: cola })).toEqual([-2, -1, 5]);
    expect(await quantities({ type: 'sale' })).toEqual([-2, -1]);
    const { data } = await history({ supplierId });
    expect(data).toMatchObject([
      { quantity: 5, supplier: { id: supplierId, name: 'Ali Traders' } },
    ]);

    const first = await history({ productId: cola, limit: 2 });
    const cursor = first.meta.nextCursor;
    expect(await quantities({ productId: cola, limit: 2, cursor })).toEqual([
      5,
    ]);
  });

  it('adds an audit log entry for every line, and none when nothing is saved', async () => {
    const [cola, tea] = [await product('Cola'), await product('Tea')];
    const lines = [cola, tea].map((productId) => ({ productId, quantity: 5 }));
    const bought = await record({
      type: 'purchase',
      lines: lines.map((l) => ({ ...l, unitPrice: 90 })),
    }).expect(201);
    await record({
      type: 'sale',
      lines: [lines[0], { ...lines[1], quantity: 6 }],
    }).expect(409);

    const log = await send('get', '/audit-logs?entity=StockMovement');
    const [first, second] = bought.body.data as Movement[];
    expect(log.body.data).toMatchObject(
      [second, first].map((m) => ({
        action: 'created',
        entityId: m.id,
        user: { name: 'Owner' },
        changes: {
          type: { from: null, to: 'purchase' },
          productId: { from: null, to: m.product.id },
          quantity: { from: null, to: 5 },
          unitPrice: { from: null, to: 90 },
        },
      })),
    );
    expect(log.body.data).toHaveLength(2);
  });

  it('records a retried sale once', async () => {
    const productId = await product('Cola');
    await buy(productId, 5).expect(201);
    const retry = () =>
      sell(productId, 1).set('Idempotency-Key', 'k1').expect(201);
    const first = await retry();
    expect((await retry()).body).toEqual(first.body);
    expect(await stock(productId)).toBe(4);
    const log = await send('get', '/audit-logs?entity=StockMovement');
    expect(log.body.data).toHaveLength(2);
  });
});
