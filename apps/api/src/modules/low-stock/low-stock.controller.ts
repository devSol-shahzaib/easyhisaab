import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiPage } from '../../core/http/pagination.js';
import { LowStockPolicy } from './low-stock.policy.js';
import {
  lowStockAlertSchema,
  type LowStockQuery,
  lowStockQuerySchema,
} from './low-stock.schema.js';
import { LowStockService } from './low-stock.service.js';

@ApiTags('stock')
@Controller('low-stock-alerts')
export class LowStockController {
  constructor(private readonly lowStock: LowStockService) {}

  /** Products at or below their reorder level, newest first. `status=closed` shows past alerts. */
  @Can(LowStockPolicy, 'read')
  @Get()
  @ApiPage(lowStockAlertSchema)
  async list(@Query({ schema: lowStockQuerySchema }) query: LowStockQuery) {
    return (await this.lowStock.list(query)).parse(lowStockAlertSchema);
  }
}
