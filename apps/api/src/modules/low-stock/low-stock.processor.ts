import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { RequestContext } from '../../core/tenancy/request-context.js';
import { TenantsService } from '../../core/tenants/tenants.service.js';
import {
  LOW_STOCK_QUEUE,
  type LowStockJob,
  LowStockQueue,
} from './low-stock.queue.js';
import { LowStockService } from './low-stock.service.js';

@Processor(LOW_STOCK_QUEUE)
export class LowStockProcessor extends WorkerHost {
  private readonly logger = new Logger(LowStockProcessor.name);

  constructor(
    private readonly lowStock: LowStockService,
    private readonly queue: LowStockQueue,
    private readonly tenants: TenantsService,
  ) {
    super();
  }

  async process({ data: { tenantId, productIds } }: Job<LowStockJob>) {
    if (!tenantId) return this.queue.checkEveryTenant(await this.tenants.ids());
    await RequestContext.run({ tenantId }, () =>
      productIds
        ? this.lowStock.check(productIds)
        : this.lowStock.checkEverything(),
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<LowStockJob> | undefined, error: Error) {
    this.logger.error({ err: error, jobId: job?.id, data: job?.data });
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    this.logger.error(error);
  }
}
