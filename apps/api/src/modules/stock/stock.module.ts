import { Module } from '@nestjs/common';
import { TenancyModule } from '../../core/tenancy/tenancy.module.js';
import { Product } from '../catalog/product.entity.js';
import { LowStockModule } from '../low-stock/low-stock.module.js';
import { Supplier } from '../suppliers/supplier.entity.js';
import { StockMovement } from './stock-movement.entity.js';
import { StockController } from './stock.controller.js';
import { StockPolicy } from './stock.policy.js';
import { StockService } from './stock.service.js';

@Module({
  imports: [
    TenancyModule.forFeature([StockMovement, Product, Supplier]),
    LowStockModule,
  ],
  controllers: [StockController],
  providers: [StockPolicy, StockService],
})
export class StockModule {}
