import { Module } from '@nestjs/common';
import { TenancyModule } from '../../core/tenancy/tenancy.module.js';
import { LowStockModule } from '../low-stock/low-stock.module.js';
import { StockMovement } from '../stock/stock-movement.entity.js';
import { CatalogPolicy } from './catalog.policy.js';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { Category } from './category.entity.js';
import { Product } from './product.entity.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  imports: [
    TenancyModule.forFeature([Category, Product, StockMovement]),
    LowStockModule,
  ],
  controllers: [CategoriesController, ProductsController],
  providers: [CatalogPolicy, CategoriesService, ProductsService],
})
export class CatalogModule {}
