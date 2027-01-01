import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ApiPage,
  type PageQuery,
  pageQuerySchema,
} from '../../core/http/pagination.js';
import { DailySummaryPolicy } from './daily-summary.policy.js';
import { dailySummarySchema } from './daily-summary.schema.js';
import { DailySummaryService } from './daily-summary.service.js';

@ApiTags('stock')
@Controller('daily-summaries')
export class DailySummaryController {
  constructor(private readonly summaries: DailySummaryService) {}

  /** One summary for each day that is over, newest first. */
  @Can(DailySummaryPolicy, 'read')
  @Get()
  @ApiPage(dailySummarySchema)
  async list(@Query({ schema: pageQuerySchema }) query: PageQuery) {
    return (await this.summaries.list(query)).parse(dailySummarySchema);
  }
}
