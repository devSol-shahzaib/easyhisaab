import { Module } from '@nestjs/common';
import { TenancyModule } from '../../core/tenancy/tenancy.module.js';
import { CatalogPolicy } from './catalog.policy.js';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { Category } from './category.entity.js';

@Module({
  imports: [TenancyModule.forFeature([Category])],
  controllers: [CategoriesController],
  providers: [CatalogPolicy, CategoriesService],
})
export class CatalogModule {}
