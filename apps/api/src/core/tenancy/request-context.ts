import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';

interface Store {
  tenantId?: string;
  userId?: string;
  requestId?: string;
}

const storage = new AsyncLocalStorage<Store>();

/**
 * Who the current request or job acts for. Every request starts with an empty
 * context; whatever learns the tenant (the auth guard, a job) sets it.
 */
export const RequestContext = {
  run<T>(store: Store, fn: () => T): T {
    return storage.run(store, fn);
  },

  setTenantId(tenantId: string) {
    const store = storage.getStore();
    if (!store) throw new Error('No request context to set the tenant on');
    store.tenantId = tenantId;
  },

  setUserId(userId: string) {
    const store = storage.getStore();
    if (!store) throw new Error('No request context to set the user on');
    store.userId = userId;
  },

  /** Throws instead of returning nothing, so a missing tenant can never mean "all tenants". */
  get tenantId(): string {
    const tenantId = storage.getStore()?.tenantId;
    if (!tenantId) throw new Error('No tenant in context');
    return tenantId;
  },

  /** The signed-in user. A background job has none. */
  get userId(): string | undefined {
    return storage.getStore()?.userId;
  },

  get requestId(): string | undefined {
    return storage.getStore()?.requestId;
  },
};

@Module({})
export class RequestContextModule implements NestModule {
  // Module middleware runs after the body parser, so the context survives into handlers.
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: { id?: string }, _res: unknown, next: () => void) =>
        // The logger's middleware runs first and sets req.id.
        RequestContext.run({ requestId: req.id }, next),
      )
      .forRoutes('{*path}');
  }
}
