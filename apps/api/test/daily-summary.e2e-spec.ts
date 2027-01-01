import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DAILY_SUMMARY_QUEUE } from '../src/modules/daily-summary/daily-summary.processor.js';
import { dayBefore, dayBounds } from '../src/modules/daily-summary/day.js';
import { createTestApp, jobsDone, resetDatabase } from './app.js';

const password = 'correct horse battery';
const HOUR = 60 * 60 * 1000;

describe('daily summaries (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let queue: Queue;
  let owner: string;
  let yesterday: string;
  let start: Date;
  let end: Date;

  const send = (method: 'get' | 'post', path: string, as = owner) => {
    const http = request(app.getHttpServer());
    return http[method](`/api/v1${path}`).auth(as, { type: 'bearer' });
  };
  /** A business that exists since long before yesterday. */
  const signup = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signup')
      .send({ businessName: email, name: 'Owner', email, password })
      .expect(201);
    await db.query(`UPDATE tenants SET created_at = '2026-01-01'`);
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
  const product = async (fields: object, as = owner) => {
    const res = await send('post', '/products', as)
      .send({ unit: 'piece', costPrice: 100, salePrice: 150, ...fields })
      .expect(201);
    return res.body.data.id as string;
  };
  /** Records movements as if it was done at `at`. */
  const move = async (at: Date, body: object, as = owner) => {
    const res = await send('post', '/stock-movements', as)
      .send(body)
      .expect(201);
    await db.query(
      'UPDATE stock_movements SET created_at = $1 WHERE batch_id = $2',
      [at, res.body.data[0].batchId],
    );
  };
  /** What the schedule does just after midnight. */
  const runJob = async () => {
    await queue.add('hourly', {});
    await jobsDone(app);
  };
  const summaries = async (as = owner) => {
    const res = await send('get', '/daily-summaries', as).expect(200);
    return res.body.data as Record<string, unknown>[];
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    queue = app.get(getQueueToken(DAILY_SUMMARY_QUEUE));
  });
  beforeEach(async () => {
    await resetDatabase(app);
    owner = await signup('owner@a.pk');
    yesterday = dayBefore(new Date());
    ({ start, end } = dayBounds(yesterday));
  });
  afterAll(() => app.close());

  it('adds up yesterday, from midnight to midnight', async () => {
    const cola = await product({ name: 'Cola', sku: 'C', reorderLevel: 5 });
    const rice = await product({
      name: 'Rice',
      sku: 'R',
      unit: 'kg',
      salePrice: 333,
    });
    await product({ name: 'Never stocked', sku: 'N', reorderLevel: 5 });
    const buy = (quantity: number, unitPrice: number) => ({
      type: 'purchase',
      lines: [{ productId: cola, quantity, unitPrice }],
    });
    const sell = (...lines: [string, number][]) => ({
      type: 'sale',
      lines: lines.map(([productId, quantity]) => ({ productId, quantity })),
    });

    // The day before counts for the stock only.
    await move(new Date(start.getTime() - 1), buy(10, 90));
    await move(start, {
      type: 'adjustment',
      note: 'opening stock',
      lines: [{ productId: rice, quantity: 2.5 }],
    });
    await move(start, buy(4, 80));
    await move(start, sell([cola, 7], [rice, 0.5]));
    await move(new Date(end.getTime() - 1), sell([cola, 2]));
    await move(end, sell([cola, 1]));
    await move(end, buy(100, 90));

    await runJob();
    expect(await summaries()).toEqual([
      {
        id: expect.any(String),
        day: yesterday,
        salesCount: 2,
        // 9 cola at 150, and half a kilo of rice at 333, rounded.
        salesValue: 1517,
        purchasesValue: 320,
        // 5 cola and 2 kg of rice, each at cost price 100.
        stockValue: 700,
        lowStockProducts: 1,
      },
    ]);
  });

  it('saves a quiet day as zeros', async () => {
    await runJob();
    expect(await summaries()).toMatchObject([
      {
        day: yesterday,
        salesCount: 0,
        salesValue: 0,
        purchasesValue: 0,
        stockValue: 0,
        lowStockProducts: 0,
      },
    ]);
  });

  it('keeps the first summary of a day when the job runs again', async () => {
    await runJob();
    const first = await summaries();
    const id = await product({ name: 'Cola', sku: 'C' });
    await move(start, {
      type: 'purchase',
      lines: [{ productId: id, quantity: 1, unitPrice: 1 }],
    });
    await runJob();
    expect(await summaries()).toEqual(first);
  });

  it('skips a business that did not exist yet', async () => {
    await db.query('UPDATE tenants SET created_at = $1', [end]);
    await runJob();
    expect(await summaries()).toEqual([]);
  });

  it('counts each business on its own', async () => {
    const other = await signup('owner@b.pk');
    const id = await product({ name: 'Tea', sku: 'T' }, other);
    await move(
      new Date(start.getTime() + HOUR),
      {
        type: 'purchase',
        lines: [{ productId: id, quantity: 3, unitPrice: 50 }],
      },
      other,
    );
    await runJob();
    expect(await summaries()).toMatchObject([
      { purchasesValue: 0, stockValue: 0 },
    ]);
    expect(await summaries(other)).toMatchObject([
      { purchasesValue: 150, stockValue: 300 },
    ]);
  });

  it('lists the newest day first, a page at a time', async () => {
    await runJob();
    await db.query(`UPDATE daily_summaries SET day = '2026-01-01'`);
    await runJob();
    const first = await send('get', '/daily-summaries?limit=1').expect(200);
    expect(first.body.data).toMatchObject([{ day: yesterday }]);
    const next = await send(
      'get',
      `/daily-summaries?limit=1&cursor=${first.body.meta.nextCursor}`,
    ).expect(200);
    expect(next.body).toMatchObject({
      data: [{ day: '2026-01-01' }],
      meta: { nextCursor: null },
    });
  });

  it('is for owners and managers only', async () => {
    const manager = await join('manager@a.pk', 'manager');
    const staff = await join('staff@a.pk', 'staff');
    await send('get', '/daily-summaries', manager).expect(200);
    await send('get', '/daily-summaries', staff).expect(403);
    await send('get', '/daily-summaries', 'no-token').expect(401);
  });
});
