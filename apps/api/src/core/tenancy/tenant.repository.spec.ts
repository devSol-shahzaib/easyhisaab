import type { Repository } from 'typeorm';
import { RequestContext } from './request-context.js';
import type { TenantScopedEntity } from './tenant-scoped.entity.js';
import { TenantRepository } from './tenant.repository.js';

class Thing {
  id: string;
  tenantId: string;
  name: string;
}

function setup() {
  const repo = {
    metadata: { name: 'Thing' },
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn().mockResolvedValue({ id: '1' }),
    count: vi.fn().mockResolvedValue(0),
    create: vi.fn((data: object) => ({ ...data })),
    insert: vi.fn().mockResolvedValue({}),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    softDelete: vi.fn().mockResolvedValue({ affected: 0 }),
  };
  const things = new TenantRepository(
    repo as unknown as Repository<Thing & TenantScopedEntity>,
  );
  return { repo, things };
}

const asTenant = <T>(fn: () => Promise<T>) =>
  RequestContext.run({ tenantId: 't1' }, fn);

describe('TenantRepository', () => {
  it('adds the tenant to every read, and wins over a tenantId in the where', async () => {
    const { repo, things } = setup();
    await asTenant(async () => {
      await things.find();
      await things.findOne({ where: { name: 'x', tenantId: 't2' } });
      await things.count({ where: [{ name: 'a' }, { name: 'b' }] });
    });
    expect(repo.find).toHaveBeenCalledWith({ where: { tenantId: 't1' } });
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { name: 'x', tenantId: 't1' },
    });
    expect(repo.count).toHaveBeenCalledWith({
      where: [
        { name: 'a', tenantId: 't1' },
        { name: 'b', tenantId: 't1' },
      ],
    });
  });

  it('inserts for the current tenant, ignoring a forged tenantId', async () => {
    const { repo, things } = setup();
    const row = await asTenant(() =>
      things.insert({ name: 'x', tenantId: 't2' }),
    );
    expect(row.tenantId).toBe('t1');
    expect(repo.insert).toHaveBeenCalledWith({ name: 'x', tenantId: 't1' });
  });

  it('updates only the current tenant’s live row and never changes id or tenantId', async () => {
    const { repo, things } = setup();
    await asTenant(() =>
      things.update('1', { name: 'y', tenantId: 't2', id: '9' } as never),
    );
    const [criteria, changes] = repo.update.mock.calls[0] as [
      Record<string, unknown>,
      object,
    ];
    expect(criteria).toMatchObject({ id: '1', tenantId: 't1' });
    expect(criteria).toHaveProperty('deletedAt');
    expect(changes).toEqual({ name: 'y' });
  });

  it('throws NOT_FOUND when no row of the tenant matched', async () => {
    const { things } = setup();
    await expect(asTenant(() => things.softDelete('1'))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('refuses to run without a tenant', async () => {
    const { repo, things } = setup();
    await expect(RequestContext.run({}, () => things.find())).rejects.toThrow(
      'No tenant',
    );
    expect(repo.find).not.toHaveBeenCalled();
  });
});
