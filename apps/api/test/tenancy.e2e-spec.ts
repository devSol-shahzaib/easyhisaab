import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  InjectTenantRepository,
  TenancyModule,
} from '../src/core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../src/core/tenancy/tenant.repository.js';
import { EntityNotFoundException } from '../src/core/tenancy/tenancy.errors.js';
import { User } from '../src/core/users/user.entity.js';
import { createTestApp, resetDatabase } from './app.js';

// Plays the part of a feature module: the users table reached only through TenantRepository.
// Bodies are deliberately unvalidated so forged fields reach the repository.
@Can.Anyone()
@Controller('test/users')
class UsersTestController {
  constructor(
    @InjectTenantRepository(User)
    private readonly users: TenantRepository<User>,
  ) {}

  @Get()
  list() {
    return this.users.find({ order: { email: 'ASC' } });
  }

  // The mistake to guard against: a where() that would let every row through.
  @Get('query')
  query() {
    return this.users
      .createQuery('u')
      .select('u.id', 'id')
      .where('TRUE')
      .orWhere('TRUE')
      .getRawMany<{ id: string }>();
  }

  // The mistake to guard against: a public route that touches tenant data.
  @Public()
  @Get('public')
  listPublic() {
    return this.users.find();
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new EntityNotFoundException('User');
    return user;
  }

  @Post()
  create(@Body() body: Partial<User>) {
    return this.users.insert({
      ...body,
      role: 'staff',
      passwordHash: 'unused',
    });
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Partial<User>) {
    return this.users.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.users.softDelete(id);
  }
}

@Module({
  imports: [TenancyModule.forFeature([User])],
  controllers: [UsersTestController],
})
class UsersTestModule {}

describe('tenant isolation (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  interface Account {
    tenantId: string;
    userId: string;
    token: string;
  }
  let a: Account;
  let b: Account;

  const as = (account: Account) => {
    const http = request(app.getHttpServer());
    const withToken = (req: request.Test) =>
      req.set('authorization', `Bearer ${account.token}`);
    return {
      get: (url: string) => withToken(http.get(url)),
      post: (url: string, body: object) => withToken(http.post(url).send(body)),
      patch: (url: string, body: object) =>
        withToken(http.patch(url).send(body)),
      delete: (url: string) => withToken(http.delete(url)),
    };
  };

  const signup = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signup')
      .send({
        businessName: email,
        name: 'Owner',
        email,
        password: 'password123',
      })
      .expect(201);
    const { tenant, user, accessToken } = res.body.data;
    return { tenantId: tenant.id, userId: user.id, token: accessToken };
  };

  const userRow = async (id: string) =>
    (
      await db.query<
        { name: string; tenant_id: string; deleted_at: Date | null }[]
      >('select name, tenant_id, deleted_at from users where id = $1', [id])
    )[0];

  beforeAll(async () => {
    app = await createTestApp([UsersTestModule]);
    db = app.get(DataSource);
  });
  beforeEach(async () => {
    await resetDatabase(app);
    a = await signup('a@example.com');
    b = await signup('b@example.com');
  });
  afterAll(() => app.close());

  it('lists only the current tenant’s rows', async () => {
    const res = await as(a).get('/api/v1/test/users').expect(200);
    expect(res.body.data.map((u: User) => u.id)).toEqual([a.userId]);
  });

  it('keeps createQuery() to the tenant’s own rows that are not deleted', async () => {
    const staff = await as(a)
      .post('/api/v1/test/users', { email: 'staff@a.com', name: 'Staff' })
      .expect(201);
    await as(a).delete(`/api/v1/test/users/${staff.body.data.id}`).expect(200);
    const res = await as(a).get('/api/v1/test/users/query').expect(200);
    expect(res.body.data).toEqual([{ id: a.userId }]);
  });

  it('hides another tenant’s row by id', async () => {
    await as(a).get(`/api/v1/test/users/${b.userId}`).expect(404);
    await as(b).get(`/api/v1/test/users/${b.userId}`).expect(200);
  });

  it('cannot update another tenant’s row', async () => {
    const res = await as(a)
      .patch(`/api/v1/test/users/${b.userId}`, { name: 'hijacked' })
      .expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect((await userRow(b.userId)).name).toBe('Owner');
  });

  it('cannot move its own row to another tenant', async () => {
    const res = await as(a)
      .patch(`/api/v1/test/users/${a.userId}`, {
        name: 'Renamed',
        tenantId: b.tenantId,
      })
      .expect(200);
    expect(res.body.data.name).toBe('Renamed');
    expect((await userRow(a.userId)).tenant_id).toBe(a.tenantId);
  });

  it('cannot delete another tenant’s row', async () => {
    await as(a).delete(`/api/v1/test/users/${b.userId}`).expect(404);
    expect((await userRow(b.userId)).deleted_at).toBeNull();
    await as(b).delete(`/api/v1/test/users/${b.userId}`).expect(200);
    expect((await userRow(b.userId)).deleted_at).not.toBeNull();
  });

  it('inserts for the current tenant even when the body names another', async () => {
    const res = await as(a)
      .post('/api/v1/test/users', {
        email: 'staff@a.com',
        name: 'Staff',
        tenantId: b.tenantId,
      })
      .expect(201);
    expect((await userRow(res.body.data.id)).tenant_id).toBe(a.tenantId);
  });

  it('cannot overwrite another tenant’s row by inserting with its id', async () => {
    await as(a)
      .post('/api/v1/test/users', { id: b.userId, email: 'x@a.com', name: 'X' })
      .expect(409);
    expect((await userRow(b.userId)).name).toBe('Owner');
  });

  it('needs a token', async () => {
    await request(app.getHttpServer()).get('/api/v1/test/users').expect(401);
  });

  it('fails closed with 500 when a public route touches tenant data', async () => {
    const res = await as(a).get('/api/v1/test/users/public').expect(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
  });

  it('keeps tenants apart under concurrent requests', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => {
        const tenant = i % 2 ? b : a;
        return as(tenant)
          .get('/api/v1/test/users')
          .then((res) => res.body.data[0].tenantId === tenant.tenantId);
      }),
    );
    expect(results.every(Boolean)).toBe(true);
  });
});
