import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, resetDatabase, whileHeld } from './app.js';

const password = 'correct horse battery';
const rice = {
  name: 'Basmati rice',
  sku: 'RICE-1',
  barcode: '8961234567890',
  unit: 'kg',
  costPrice: 25000,
  salePrice: 32050,
  reorderLevel: 12.345,
};

interface Product {
  id: string;
  name: string;
}

describe('products (e2e)', () => {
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
    send('post', '/products', as).send(body);
  const add = async (body: object = {}, as = owner) =>
    (await create({ ...rice, ...body }, as).expect(201)).body.data as Product;
  const patch = (id: string, body: object, as = owner) =>
    send('patch', `/products/${id}`, as).send(body);
  const category = async (name: string, as = owner) =>
    (await send('post', '/categories', as).send({ name }).expect(201)).body.data
      .id as string;
  const list = async (query: object = {}, as = owner) =>
    (await send('get', '/products', as).query(query).expect(200)).body as {
      data: Product[];
      meta: { nextCursor: string | null };
    };
  const names = async (query: object = {}, as = owner) =>
    (await list(query, as)).data.map((p) => p.name);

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

  it('lets the owner and managers add, change and delete', async () => {
    const categoryId = await category('Food');
    for (const as of [owner, manager]) {
      const created = await create({ ...rice, categoryId }, as).expect(201);
      const { id } = created.body.data;
      const product = {
        ...rice,
        categoryId,
        id: expect.any(String),
        stock: 0,
      };
      expect(created.body.data).toEqual(product);
      const read = await send('get', `/products/${id}`, as).expect(200);
      expect(read.body.data).toEqual(product);

      const change = { salePrice: 0, barcode: null, categoryId: null };
      const changed = await patch(id, change, as).expect(200);
      expect(changed.body.data).toEqual({ ...product, ...change });

      await send('delete', `/products/${id}`, as).expect(204);
      await send('get', `/products/${id}`, as).expect(404);
      await patch(id, change, as).expect(404);
    }
  });

  it('needs only the name, SKU, unit and prices', async () => {
    const res = await create({
      name: 'Cup',
      sku: 'C',
      unit: 'piece',
      costPrice: 1,
      salePrice: 2,
    }).expect(201);
    expect(res.body.data).toMatchObject({
      barcode: null,
      reorderLevel: 0,
      categoryId: null,
    });
  });

  it('shows staff everything but the cost price, and lets them change nothing', async () => {
    const { id } = await add();
    const visible: Record<string, unknown> = {
      ...rice,
      id,
      categoryId: null,
      stock: 0,
    };
    delete visible.costPrice;
    expect((await list({}, staff)).data).toEqual([visible]);
    const res = await send('get', `/products/${id}`, staff).expect(200);
    expect(res.body.data).toEqual(visible);

    await create({ ...rice, sku: 'X' }, staff).expect(403);
    await patch(id, { name: 'x' }, staff).expect(403);
    await send('delete', `/products/${id}`, staff).expect(403);
  });

  it('needs a token', async () => {
    await request(app.getHttpServer()).get('/api/v1/products').expect(401);
  });

  it('keeps SKUs and barcodes unique until the product is deleted', async () => {
    const { id } = await add();
    const other = await add({ sku: 'B', barcode: null });
    await add({ sku: 'C', barcode: null });

    const sku = await create({ ...rice, sku: 'rice-1', barcode: null });
    expect([sku.status, sku.body.error.code]).toEqual([409, 'SKU_TAKEN']);
    const barcode = await patch(other.id, { barcode: rice.barcode });
    expect([barcode.status, barcode.body.error.code]).toEqual([
      409,
      'BARCODE_TAKEN',
    ]);

    await send('delete', `/products/${id}`).expect(204);
    await add();
  });

  it('allows fractions only for units that have them', async () => {
    const res = await create({ ...rice, unit: 'piece' }).expect(400);
    expect(res.body.error.code).toBe('QUANTITY_NOT_WHOLE');

    // Either field can break the rule against the value already saved.
    const { id } = await add();
    await patch(id, { unit: 'box' }).expect(400);
    await patch(id, { unit: 'box', reorderLevel: 3 }).expect(200);
    await patch(id, { reorderLevel: 0.5 }).expect(400);
  });

  it('refuses a category that is deleted or belongs to another business', async () => {
    const other = await signup('owner@b.pk');
    const deleted = await category('Old');
    await send('delete', `/categories/${deleted}`).expect(204);
    const { id } = await add();
    for (const categoryId of [deleted, await category('Theirs', other)]) {
      const res = await create({ ...rice, sku: 'N', categoryId }).expect(400);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
      await patch(id, { categoryId }).expect(400);
    }
  });

  it('keeps a category while it has products', async () => {
    const categoryId = await category('Food');
    const { id } = await add({ categoryId });
    const res = await send('delete', `/categories/${categoryId}`).expect(409);
    expect(res.body.error.code).toBe('CATEGORY_IN_USE');
    await send('delete', `/products/${id}`).expect(204);
    await send('delete', `/categories/${categoryId}`).expect(204);
  });

  it('never leaves a product in a category deleted at the same moment', async () => {
    const categoryId = await category('Food');
    const { id } = await add({ sku: 'B', barcode: null });
    const [created, moved, deleted] = await whileHeld(
      app,
      { table: 'categories', id: categoryId },
      () => [
        create({ ...rice, categoryId }),
        patch(id, { categoryId }),
        send('delete', `/categories/${categoryId}`),
      ],
    );
    // Whoever comes first wins, but never both.
    expect([
      [201, 200, 409],
      [400, 400, 204],
    ]).toContainEqual([created.status, moved.status, deleted.status]);
  });

  it('searches part of the name or SKU, taking wildcards literally', async () => {
    await add();
    await add({ name: 'Milk 100% fresh', sku: 'M_1', barcode: '222' });
    await add({ name: 'Tea', sku: 'rice-free', barcode: '333' });
    expect(await names({ search: 'RICE' })).toEqual(['Basmati rice', 'Tea']);
    expect(await names({ search: '%' })).toEqual(['Milk 100% fresh']);
    expect(await names({ search: '_' })).toEqual(['Milk 100% fresh']);
    expect(await names({ search: '\\' })).toEqual([]);
    expect(await names({ barcode: '222' })).toEqual(['Milk 100% fresh']);
    expect(await names({ barcode: '22' })).toEqual([]);
  });

  it('pages a filtered search, even through equal names', async () => {
    const categoryId = await category('Drinks');
    const wanted: string[] = [];
    for (let i = 0; i < 5; i++)
      wanted.push(
        (await add({ name: 'cola', sku: `S${i}`, barcode: null, categoryId }))
          .id,
      );
    // Matches by SKU only, and sorts first.
    wanted.unshift(
      (await add({ name: 'Big', sku: 'COLA-9', barcode: null, categoryId })).id,
    );
    await add({ name: 'Cola', sku: 'elsewhere', barcode: null });

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await list({
        search: 'cola',
        categoryId,
        limit: 2,
        ...(cursor && { cursor }),
      });
      seen.push(...page.data.map((p) => p.id));
      cursor = page.meta.nextCursor;
    } while (cursor && ++pages < 10);
    expect(seen).toEqual(wanted);
  });

  it('hides another business’s products', async () => {
    const { id } = await add();
    const other = await signup('owner@b.pk');
    expect(await names({}, other)).toEqual([]);
    expect(await names({ search: 'rice' }, other)).toEqual([]);
    await send('get', `/products/${id}`, other).expect(404);
    await patch(id, { name: 'x' }, other).expect(404);
    await send('delete', `/products/${id}`, other).expect(404);
    await add({}, other);
    expect(await names()).toEqual(['Basmati rice']);
  });

  it('records prices as numbers in the audit log', async () => {
    const { id } = await add();
    await patch(id, { salePrice: 33000, reorderLevel: 12.345 }).expect(200);
    const res = await send('get', `/audit-logs?entityId=${id}`).expect(200);
    expect(res.body.data[0]).toMatchObject({
      action: 'updated',
      entity: 'Product',
    });
    expect(res.body.data[0].changes).toEqual({
      salePrice: { from: 32050, to: 33000 },
    });
  });

  it.each([
    { name: ' ' },
    { sku: '' },
    { barcode: '' },
    { unit: 'dozen' },
    { costPrice: 1.5 },
    { salePrice: -1 },
    { reorderLevel: 0.0001 },
    { reorderLevel: -1 },
    { categoryId: 'nope' },
  ])('rejects %j', async (body) => {
    const res = await create({ ...rice, ...body }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    const { id } = await add();
    await patch(id, body).expect(400);
  });

  it('rejects a change with no fields', async () => {
    const { id } = await add();
    const res = await patch(id, {}).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});
