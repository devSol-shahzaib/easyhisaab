import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity.js';
import { UserPolicy } from './user.policy.js';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  providers: [UserPolicy],
  exports: [TypeOrmModule],
})
export class UsersModule {}
