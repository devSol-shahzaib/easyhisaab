import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { SignupController } from './signup.controller.js';
import { SignupService } from './signup.service.js';
import { Tenant } from './tenant.entity.js';
import { TenantsService } from './tenants.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Tenant]), UsersModule, AuthModule],
  controllers: [SignupController],
  providers: [SignupService, TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
