import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TenancyModule } from '../../core/tenancy/tenancy.module.js';
import { TenantsModule } from '../../core/tenants/tenants.module.js';
import { Product } from '../catalog/product.entity.js';
import { StockMovement } from '../stock/stock-movement.entity.js';
import { LowStockAlert } from './low-stock-alert.entity.js';
import { LowStockController } from './low-stock.controller.js';
import { LowStockPolicy } from './low-stock.policy.js';
import { LowStockProcessor } from './low-stock.processor.js';
import { LOW_STOCK_QUEUE, LowStockQueue } from './low-stock.queue.js';
import { LowStockService } from './low-stock.service.js';

@Module({
  imports: [
    BullModule.registerQueue({ name: LOW_STOCK_QUEUE }),
    TenancyModule.forFeature([LowStockAlert, Product, StockMovement]),
    TenantsModule,
  ],
  controllers: [LowStockController],
  providers: [
    LowStockPolicy,
    LowStockProcessor,
    LowStockQueue,
    LowStockService,
  ],
  exports: [LowStockQueue],
})
export class LowStockModule {}
