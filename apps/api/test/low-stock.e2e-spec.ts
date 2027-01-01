import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RequestContext } from '../src/core/tenancy/request-context.js';
import { LOW_STOCK_QUEUE } from '../src/modules/low-stock/low-stock.queue.js';
import { LowStockService } from '../src/modules/low-stock/low-stock.service.js';
import { createTestApp, jobsDone, resetDatabase } from './app.js';

const password = 'correct horse battery';

interface Alert {
  id: string;
  product: { id: string; name: string };
}

describe('low-stock alerts (e2e)', () => {
  let app: NestExpressApplication;
  let queue: Queue;
  let owner: string;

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
  const product = async (name: string, reorderLevel?: number, as = owner) => {
    const res = await send('post', '/products', as)
      .send({
        name,
        sku: name,
        unit: 'piece',
        costPrice: 1,
        salePrice: 2,
        reorderLevel,
      })
      .expect(201);
    return res.body.data.id as string;
  };
  const move = (productId: string, quantity: number, as = owner) =>
    send('post', '/stock-movements', as)
      .send({ type: 'adjustment', note: 'x', lines: [{ productId, quantity }] })
      .expect(201);
  const alerts = async (status = 'open', as = owner) => {
    await jobsDone(app);
    const res = await send('get', '/low-stock-alerts', as)
      .query({ status })
      .expect(200);
    return res.body.data as Alert[];
  };
  const names = async (status?: string, as?: string) =>
    (await alerts(status, as)).map((a) => a.product.name);

  beforeAll(async () => {
    app = await createTestApp();
    queue = app.get(getQueueToken(LOW_STOCK_QUEUE));
  });
  beforeEach(async () => {
    await resetDatabase(app);
    owner = await signup('owner@a.pk');
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => app.close());

  it('opens one alert at the reorder level and closes it above', async () => {
    const id = await product('Cola', 5);
    await move(id, 6);
    expect(await alerts()).toEqual([]);

    await move(id, -1);
    const alert = {
      id: expect.any(String),
      product: { id, name: 'Cola' },
      stock: 5,
      reorderLevel: 5,
      createdAt: expect.any(String),
      closedAt: null,
    };
    expect(await alerts()).toEqual([alert]);
    await move(id, -1);
    expect(await alerts()).toEqual([alert]);
    expect(await alerts('closed')).toEqual([]);

    await move(id, 10);
    expect(await alerts()).toEqual([]);
    expect(await alerts('closed')).toEqual([
      { ...alert, closedAt: expect.any(String) },
    ]);

    // Low again is a new alert.
    await move(id, -10);
    expect(await names()).toEqual(['Cola']);
    expect(await names('closed')).toEqual(['Cola']);
  });

  it('warns about a sold out product, but not about one that never had stock', async () => {
    const id = await product('Cola');
    const never = await product('Tea');
    await send('patch', `/products/${never}`)
      .send({ reorderLevel: 3 })
      .expect(200);
    await move(id, 1);
    expect(await alerts()).toEqual([]);
    await move(id, -1);
    expect(await names()).toEqual(['Cola']);
  });

  it('follows a changed reorder level', async () => {
    const id = await product('Cola', 5);
    await move(id, 10);
    const level = (reorderLevel: number) =>
      send('patch', `/products/${id}`).send({ reorderLevel }).expect(200);
    await level(10);
    expect(await names()).toEqual(['Cola']);
    await level(9);
    expect(await names()).toEqual([]);
  });

  it('closes the alert of a deleted product, which keeps its name', async () => {
    const id = await product('Cola');
    await move(id, 1);
    await move(id, -1);
    expect(await names()).toEqual(['Cola']);
    await send('delete', `/products/${id}`).expect(204);
    expect(await names()).toEqual([]);
    expect(await names('closed')).toEqual(['Cola']);
  });

  it('still sells when Redis does not answer, and catches up at night', async () => {
    const other = await signup('owner@b.pk');
    const [mine, theirs] = [
      await product('Mine'),
      await product('Theirs', 0, other),
    ];
    const deleted = await product('Deleted');
    await move(deleted, 1);
    await move(deleted, -1);
    expect(await names()).toEqual(['Deleted']);

    const add = vi.spyOn(queue, 'add');
    add.mockReturnValue(new Promise(() => undefined));
    await move(mine, 1);
    await move(mine, -1);
    add.mockRejectedValue(new Error('Redis is down'));
    await move(theirs, 1, other);
    await move(theirs, -1, other);
    await send('delete', `/products/${deleted}`).expect(204);
    expect(await names()).toEqual(['Deleted']);
    add.mockRestore();

    await queue.add('nightly', {});
    expect(await names()).toEqual(['Mine']);
    expect(await names('open', other)).toEqual(['Theirs']);
  });

  it('runs the check every night', async () => {
    await vi.waitFor(async () =>
      expect(await queue.getJobSchedulers()).toMatchObject([
        { key: 'nightly', pattern: '0 3 * * *', tz: 'Asia/Karachi' },
      ]),
    );
  });

  it('opens one alert when several checks run at the same moment', async () => {
    const id = await product('Cola');
    await move(id, 1);
    await jobsDone(app);
    const add = vi.spyOn(queue, 'add').mockResolvedValue(undefined as never);
    await move(id, -1);
    expect(add).toHaveBeenCalledOnce();

    const [{ tenant_id: tenantId }] = await app
      .get(DataSource)
      .query<{ tenant_id: string }[]>('SELECT tenant_id FROM products');
    const service = app.get(LowStockService);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        RequestContext.run({ tenantId }, () => service.check([id])),
      ),
    );
    expect(await names()).toEqual(['Cola']);
  });

  it('records alerts in the audit log without a user', async () => {
    const id = await product('Cola');
    await move(id, 1);
    await move(id, -1);
    await alerts();
    const res = await send('get', '/audit-logs?entity=LowStockAlert');
    expect(res.body.data).toMatchObject([
      { action: 'created', user: null, changes: { productId: { to: id } } },
    ]);
  });

  it('shows alerts to owners and managers of the business only', async () => {
    const id = await product('Cola');
    await move(id, 1);
    await move(id, -1);
    const manager = await join('manager@a.pk', 'manager');
    const staff = await join('staff@a.pk', 'staff');
    expect(await names('open', manager)).toEqual(['Cola']);
    expect(await names('open', await signup('owner@b.pk'))).toEqual([]);
    await send('get', '/low-stock-alerts', staff).expect(403);
    await send('get', '/low-stock-alerts', 'no-token').expect(401);
    await send('get', '/low-stock-alerts?status=x').expect(400);
  });
});
