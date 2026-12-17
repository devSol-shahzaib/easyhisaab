import {
  Body,
  type CanActivate,
  Controller,
  Delete,
  type ExecutionContext,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RequestContext } from '../src/core/tenancy/request-context.js';
import {
  InjectTenantRepository,
  TenancyModule,
} from '../src/core/tenancy/tenancy.module.js';
import type { TenantRepository } from '../src/core/tenancy/tenant.repository.js';
import { AppException } from '../src/core/http/app-exception.js';
import { User } from '../src/core/users/user.entity.js';
import { createTestApp, resetDatabase } from './app.js';

/** Stands in for the auth guard (chunk 4): takes the tenant from a header. Test-only. */
@Injectable()
class TestTenantGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const tenantId = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string> }>().headers[
      'x-test-tenant'
    ];
    if (tenantId) RequestContext.setTenantId(tenantId);
    return true;
  }
}

// Plays the part of a feature module: the users table reached only through TenantRepository.
// Bodies are deliberately unvalidated so forged fields reach the repository.
@UseGuards(TestTenantGuard)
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

  @Get(':id')
  async get(@Param('id') id: string) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new AppException('NOT_FOUND', 'User not found', 404);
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
  let a: { tenantId: string; userId: string };
  let b: { tenantId: string; userId: string };

  const as = (tenant: { tenantId: string } | null) => {
    const http = request(app.getHttpServer());
    const withTenant = (req: request.Test) =>
      tenant ? req.set('x-test-tenant', tenant.tenantId) : req;
    return {
      get: (url: string) => withTenant(http.get(url)),
      post: (url: string, body: object) =>
        withTenant(http.post(url).send(body)),
      patch: (url: string, body: object) =>
        withTenant(http.patch(url).send(body)),
      delete: (url: string) => withTenant(http.delete(url)),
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
    return { tenantId: res.body.data.tenant.id, userId: res.body.data.user.id };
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

  it('fails closed with 500 when no tenant is set', async () => {
    const res = await as(null).get('/api/v1/test/users').expect(500);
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
