import { Module } from '@nestjs/common';
import { TenancyModule } from '../../core/tenancy/tenancy.module.js';
import { Supplier } from './supplier.entity.js';
import { SupplierPolicy } from './supplier.policy.js';
import { SuppliersController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';

@Module({
  imports: [TenancyModule.forFeature([Supplier])],
  controllers: [SuppliersController],
  providers: [SupplierPolicy, SuppliersService],
})
export class SuppliersModule {}
