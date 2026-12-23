import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { User } from './user.entity.js';
import { UserPolicy } from './user.policy.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([User]), TenancyModule.forFeature([User])],
  controllers: [UsersController],
  providers: [UserPolicy, UsersService],
  exports: [TypeOrmModule],
})
export class UsersModule {}
