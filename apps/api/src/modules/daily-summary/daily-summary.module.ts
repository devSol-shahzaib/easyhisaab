import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TenancyModule } from '../../core/tenancy/tenancy.module.js';
import { TenantsModule } from '../../core/tenants/tenants.module.js';
import { Product } from '../catalog/product.entity.js';
import { StockMovement } from '../stock/stock-movement.entity.js';
import { DailySummaryController } from './daily-summary.controller.js';
import { DailySummary } from './daily-summary.entity.js';
import { DailySummaryPolicy } from './daily-summary.policy.js';
import {
  DAILY_SUMMARY_QUEUE,
  DailySummaryProcessor,
} from './daily-summary.processor.js';
import { DailySummaryService } from './daily-summary.service.js';

@Module({
  imports: [
    BullModule.registerQueue({ name: DAILY_SUMMARY_QUEUE }),
    TenancyModule.forFeature([DailySummary, Product, StockMovement]),
    TenantsModule,
  ],
  controllers: [DailySummaryController],
  providers: [DailySummaryPolicy, DailySummaryProcessor, DailySummaryService],
})
export class DailySummaryModule {}
