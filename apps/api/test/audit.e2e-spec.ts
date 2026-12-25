import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RequestContext } from '../src/core/tenancy/request-context.js';
import type { TenantRepository } from '../src/core/tenancy/tenant.repository.js';
import type { User } from '../src/core/users/user.entity.js';
import type { Changes } from '../src/core/audit/audit-log.entity.js';
import { createTestApp, resetDatabase } from './app.js';

const password = 'correct horse battery';

interface Account {
  id: string;
  tenantId: string;
  token: string;
}

interface Entry {
  id: string;
  changes: Changes;
}

describe('audit log (e2e)', () => {
  let app: NestExpressApplication;
  let users: TenantRepository<User>;
  let owner: Account;

  const http = () => request(app.getHttpServer());
  const signup = async (email: string): Promise<Account> => {
    const res = await http()
      .post('/api/v1/signup')
      .send({ businessName: email, name: 'Owner', email, password })
      .expect(201);
    const { user, tenant, accessToken } = res.body.data;
    return { id: user.id, tenantId: tenant.id, token: accessToken };
  };
  const invite = async (email: string, role: string) => {
    const res = await http()
      .post('/api/v1/invites')
      .auth(owner.token, { type: 'bearer' })
      .send({ email, role })
      .expect(201);
    return res.body.data as { id: string; token: string; expiresAt: string };
  };
  const join = async (email: string, role: string): Promise<Account> => {
    const { token } = await invite(email, role);
    await http()
      .post('/api/v1/invites/accept')
      .send({ token, name: role, password })
      .expect(201);
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const { user, accessToken } = res.body.data;
    return { id: user.id, tenantId: owner.tenantId, token: accessToken };
  };
  const changeRole = (id: string, role: string) =>
    http()
      .patch(`/api/v1/users/${id}`)
      .auth(owner.token, { type: 'bearer' })
      .send({ role });
  const remove = (as: Account, id: string) =>
    http().delete(`/api/v1/users/${id}`).auth(as.token, { type: 'bearer' });
  const read = (as: Account, query: object = {}) =>
    http()
      .get('/api/v1/audit-logs')
      .query(query)
      .auth(as.token, { type: 'bearer' });
  const entries = async (query: object = {}) =>
    (await read(owner, query).expect(200)).body.data as Entry[];

  beforeAll(async () => {
    app = await createTestApp();
    users = app.get('TenantRepository<User>', { strict: false });
  });
  beforeEach(async () => {
    await resetDatabase(app);
    owner = await signup('owner@a.pk');
  });
  afterAll(() => app.close());

  it('records a create, without the token hash', async () => {
    const { id, expiresAt } = await invite('staff@a.pk', 'staff');
    expect(await entries()).toEqual([
      {
        id: expect.any(String),
        user: { id: owner.id, name: 'Owner' },
        action: 'created',
        entity: 'Invite',
        entityId: id,
        changes: {
          email: { from: null, to: 'staff@a.pk' },
          role: { from: null, to: 'staff' },
          expiresAt: { from: null, to: expiresAt },
        },
        requestId: expect.any(String),
        createdAt: expect.any(String),
      },
    ]);
  });

  it('records only the fields an update changed, with the request id', async () => {
    const staff = await join('staff@a.pk', 'staff');
    const res = await changeRole(staff.id, 'manager').expect(200);
    const [entry] = await entries();
    expect(entry).toMatchObject({
      user: { id: owner.id },
      action: 'updated',
      entity: 'User',
      entityId: staff.id,
      requestId: res.headers['x-request-id'],
    });
    expect(entry.changes).toEqual({ role: { from: 'staff', to: 'manager' } });
  });

  it('writes nothing for an update that changes nothing', async () => {
    const staff = await join('staff@a.pk', 'staff');
    const before = await entries();
    await changeRole(staff.id, 'staff').expect(200);
    expect(await entries()).toEqual(before);
  });

  it('records a delete, and still names a user who was removed later', async () => {
    const manager = await join('manager@a.pk', 'manager');
    const staff = await join('staff@a.pk', 'staff');
    await remove(manager, staff.id).expect(204);
    await remove(owner, manager.id).expect(204);
    const [entry] = await entries({ entityId: staff.id });
    expect(entry).toMatchObject({
      user: { id: manager.id, name: 'manager' },
      action: 'deleted',
      entity: 'User',
    });
    expect(entry.changes.email).toEqual({ from: 'staff@a.pk', to: null });
  });

  it('records an accepted invite as done by the new user, without the password hash', async () => {
    const staff = await join('staff@a.pk', 'staff');
    const [entry] = await entries({ entity: 'User' });
    expect(entry).toMatchObject({
      user: { id: staff.id, name: 'staff' },
      action: 'created',
      entityId: staff.id,
    });
    expect(Object.keys(entry.changes).sort()).toEqual([
      'email',
      'name',
      'role',
    ]);
  });

  it('filters by entity, row and user', async () => {
    const staff = await join('staff@a.pk', 'staff');
    expect(await entries()).toHaveLength(2);
    expect(await entries({ entity: 'Invite' })).toHaveLength(1);
    expect(await entries({ entityId: staff.id })).toHaveLength(1);
    expect(await entries({ userId: staff.id })).toHaveLength(1);
    expect(await entries({ entity: 'Nope' })).toEqual([]);
    await read(owner, { userId: 'nope' }).expect(400);
  });

  it('undoes the change when its entry cannot be saved', async () => {
    const nobody = '00000000-0000-4000-8000-000000000000';
    const context = { tenantId: owner.tenantId, userId: nobody };
    await RequestContext.run(context, async () => {
      await expect(users.update(owner.id, { name: 'X' })).rejects.toThrow();
      await expect(users.softDelete(owner.id)).rejects.toThrow();
      await expect(
        users.insert({
          email: 'x@a.pk',
          name: 'X',
          role: 'staff',
          passwordHash: 'unused',
        }),
      ).rejects.toThrow();
    });
    const rows = await app
      .get(DataSource)
      .query('select name, deleted_at from users');
    expect(rows).toEqual([{ name: 'Owner', deleted_at: null }]);
    expect(await entries()).toEqual([]);
  });

  it('records a change made by a job with no user', async () => {
    await RequestContext.run({ tenantId: owner.tenantId }, () =>
      users.update(owner.id, { name: 'Renamed' }),
    );
    expect((await entries())[0]).toMatchObject({ user: null, requestId: null });
  });

  it('survives users changing each other at the same time', async () => {
    const staff = await join('staff@a.pk', 'staff');
    const rename = (by: string, id: string, name: string) =>
      RequestContext.run({ tenantId: owner.tenantId, userId: by }, () =>
        users.update(id, { name }),
      );
    for (let i = 0; i < 20; i++) {
      await Promise.all([
        rename(owner.id, staff.id, `s${i}`),
        rename(staff.id, owner.id, `o${i}`),
      ]);
    }
    expect(await entries({ entityId: staff.id })).toHaveLength(21);
  });

  it('is for the owner only', async () => {
    const manager = await join('manager@a.pk', 'manager');
    const staff = await join('staff@a.pk', 'staff');
    const res = await read(manager).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await read(staff).expect(403);
    await http().get('/api/v1/audit-logs').expect(401);
  });

  it('hides another business’s entries', async () => {
    const { id } = await invite('staff@a.pk', 'staff');
    const other = await signup('owner@b.pk');
    for (const query of [{}, { entityId: id }, { userId: owner.id }]) {
      expect((await read(other, query).expect(200)).body.data).toEqual([]);
    }
  });
});
