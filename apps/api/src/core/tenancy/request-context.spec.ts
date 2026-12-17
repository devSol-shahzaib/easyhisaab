import { setTimeout as sleep } from 'node:timers/promises';
import { RequestContext } from './request-context.js';

describe('RequestContext', () => {
  it('keeps concurrent requests apart across awaits', async () => {
    const handle = (tenantId: string, delay: number) =>
      RequestContext.run({}, async () => {
        RequestContext.setTenantId(tenantId);
        await sleep(delay);
        return RequestContext.tenantId;
      });
    const results = await Promise.all([
      handle('a', 20),
      handle('b', 5),
      handle('c', 10),
    ]);
    expect(results).toEqual(['a', 'b', 'c']);
  });

  it('throws when no tenant has been set', () => {
    RequestContext.run({}, () => {
      expect(() => RequestContext.tenantId).toThrow('No tenant in context');
    });
  });

  it('throws outside any request context', () => {
    expect(() => RequestContext.tenantId).toThrow('No tenant in context');
    expect(() => RequestContext.setTenantId('a')).toThrow('No request context');
  });
});
