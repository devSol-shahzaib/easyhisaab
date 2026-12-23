import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, resetDatabase } from './app.js';

const password = 'correct horse battery';

interface Account {
  id: string;
  token: string;
  cookie: string;
}

describe('users (e2e)', () => {
  let app: NestExpressApplication;
  let owner: Account;
  let manager: Account;
  let staff: Account;

  const http = () => request(app.getHttpServer());
  const login = async (email: string): Promise<Account> => {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const { user, accessToken } = res.body.data;
    return {
      id: user.id,
      token: accessToken,
      cookie: res.headers['set-cookie'][0].split(';')[0],
    };
  };
  const signup = async (email: string) => {
    await http()
      .post('/api/v1/signup')
      .send({ businessName: email, name: 'Owner', email, password })
      .expect(201);
    return login(email);
  };
  const join = async (email: string, role: string) => {
    const invited = await http()
      .post('/api/v1/invites')
      .auth(owner.token, { type: 'bearer' })
      .send({ email, role })
      .expect(201);
    await http()
      .post('/api/v1/invites/accept')
      .send({ token: invited.body.data.token, name: role, password })
      .expect(201);
    return login(email);
  };

  const list = (as: Account) =>
    http().get('/api/v1/users').auth(as.token, { type: 'bearer' });
  const changeRole = (as: Account, id: string, role: string) =>
    http()
      .patch(`/api/v1/users/${id}`)
      .auth(as.token, { type: 'bearer' })
      .send({ role });
  const remove = (as: Account, id: string) =>
    http().delete(`/api/v1/users/${id}`).auth(as.token, { type: 'bearer' });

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

  it('lists the team for the owner and managers, without password hashes', async () => {
    const res = await list(owner).expect(200);
    expect(res.body.data).toEqual([
      { id: owner.id, email: 'owner@a.pk', name: 'Owner', role: 'owner' },
      {
        id: manager.id,
        email: 'manager@a.pk',
        name: 'manager',
        role: 'manager',
      },
      { id: staff.id, email: 'staff@a.pk', name: 'staff', role: 'staff' },
    ]);
    expect((await list(manager).expect(200)).body).toEqual(res.body);
  });

  it('lets the owner change a role, effective with the token they already have', async () => {
    await list(staff).expect(403);
    const res = await changeRole(owner, staff.id, 'manager').expect(200);
    expect(res.body.data).toMatchObject({ id: staff.id, role: 'manager' });
    await list(staff).expect(200);

    await changeRole(owner, staff.id, 'staff').expect(200);
    await list(staff).expect(403);
  });

  it('does not let a manager change roles', async () => {
    const res = await changeRole(manager, staff.id, 'manager').expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await changeRole(manager, manager.id, 'staff').expect(403);
  });

  it('removes a user, ending their access token and login at once', async () => {
    await remove(owner, manager.id).expect(204);
    await list(manager).expect(401);
    const res = await http()
      .post('/api/v1/auth/refresh')
      .set('cookie', manager.cookie)
      .expect(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    await http()
      .post('/api/v1/auth/login')
      .send({ email: 'manager@a.pk', password })
      .expect(401);

    expect((await list(owner).expect(200)).body.data).toHaveLength(2);
    await remove(owner, manager.id).expect(404);
    await changeRole(owner, manager.id, 'staff').expect(404);
  });

  it('lets a removed email be invited again, as a new account', async () => {
    await remove(owner, staff.id).expect(204);
    const again = await join('staff@a.pk', 'staff');
    expect(again.id).not.toBe(staff.id);
  });

  it('lets a manager remove staff, but not managers', async () => {
    await remove(manager, staff.id).expect(204);
    const other = await join('other@a.pk', 'manager');
    await remove(manager, other.id).expect(403);
    await remove(manager, manager.id).expect(403);
  });

  it('never changes or removes the owner, not even for themselves', async () => {
    for (const as of [owner, manager]) {
      await changeRole(as, owner.id, 'staff').expect(403);
      await remove(as, owner.id).expect(403);
    }
    await list(owner).expect(200);
  });

  it('keeps staff out of every route', async () => {
    await list(staff).expect(403);
    await changeRole(staff, staff.id, 'manager').expect(403);
    await remove(staff, manager.id).expect(403);
  });

  it('needs a token', async () => {
    await http().get('/api/v1/users').expect(401);
  });

  it('hides another business’s users', async () => {
    const other = await signup('owner@b.pk');
    expect((await list(other).expect(200)).body.data).toHaveLength(1);
    await changeRole(other, staff.id, 'manager').expect(404);
    const res = await remove(other, staff.id).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await list(manager).expect(200);
  });

  it('rejects an owner role and an id that is not a UUID', async () => {
    const res = await changeRole(owner, staff.id, 'owner').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    await remove(owner, 'nope').expect(400);
  });
});
