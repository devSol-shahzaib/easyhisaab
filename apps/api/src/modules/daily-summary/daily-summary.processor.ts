import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { RequestContext } from '../../core/tenancy/request-context.js';
import { TenantsService } from '../../core/tenants/tenants.service.js';
import { DailySummaryService } from './daily-summary.service.js';
import { dayBefore, dayBounds } from './day.js';

export const DAILY_SUMMARY_QUEUE = 'daily-summary';

/** Empty for the scheduled job, which adds one job for every business. */
type DailySummaryJob = { tenantId: string; day: string } | { tenantId?: never };

@Processor(DAILY_SUMMARY_QUEUE)
export class DailySummaryProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(DailySummaryProcessor.name);

  constructor(
    @InjectQueue(DAILY_SUMMARY_QUEUE)
    private readonly queue: Queue<DailySummaryJob>,
    private readonly summaries: DailySummaryService,
    private readonly tenants: TenantsService,
  ) {
    super();
    queue.on('error', (e) => this.logger.error(e));
  }

  onApplicationBootstrap() {
    // The run at 00:05 in Pakistan does the work. BullMQ skips a run that comes due while the
    // api is off, so the other hours catch up and otherwise find nothing to do.
    this.queue
      .upsertJobScheduler('hourly', { pattern: '5 * * * *' })
      .catch((e: unknown) => this.logger.error(e));
  }

  async process({ data }: Job<DailySummaryJob>) {
    if (data.tenantId)
      return RequestContext.run({ tenantId: data.tenantId }, () =>
        this.summaries.summarize(data.day),
      );
    // Decided once here, so a job that is tried again after midnight keeps its day.
    const day = dayBefore(new Date());
    const tenantIds = await this.tenants.ids({
      createdBefore: dayBounds(day).end,
    });
    await this.queue.addBulk(
      tenantIds.map((tenantId) => ({
        name: 'tenant',
        data: { tenantId, day },
      })),
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<DailySummaryJob> | undefined, error: Error) {
    this.logger.error({ err: error, jobId: job?.id, data: job?.data });
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    this.logger.error(error);
  }
}
