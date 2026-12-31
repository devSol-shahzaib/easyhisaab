import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import { RequestContext } from '../../core/tenancy/request-context.js';

export const LOW_STOCK_QUEUE = 'low-stock';

export interface LowStockJob {
  /** Left out by the nightly job, which adds one job for every business. */
  tenantId?: string;
  /** Left out to check every product. */
  productIds?: string[];
}

@Injectable()
export class LowStockQueue implements OnApplicationBootstrap {
  private readonly logger = new Logger(LowStockQueue.name);

  constructor(
    @InjectQueue(LOW_STOCK_QUEUE) private readonly queue: Queue<LowStockJob>,
  ) {
    queue.on('error', (e) => this.logger.error(e));
  }

  onApplicationBootstrap() {
    // Catches what a lost job missed. Saved in Redis under this name, so every copy of the api shares one schedule.
    this.queue
      .upsertJobScheduler('nightly', {
        pattern: '0 3 * * *',
        tz: 'Asia/Karachi',
      })
      .catch((e: unknown) => this.logger.error(e));
  }

  /**
   * Checks these products of the current tenant soon. Call it after the change is
   * committed. Nobody waits for Redis here, so a sale still works when it is down.
   */
  check(productIds: string[]) {
    this.queue
      .add('products', { tenantId: RequestContext.tenantId, productIds })
      .catch((e: unknown) => this.logger.error(e));
  }

  async checkEveryTenant(tenantIds: string[]) {
    await this.queue.addBulk(
      tenantIds.map((tenantId) => ({ name: 'tenant', data: { tenantId } })),
    );
  }
}
