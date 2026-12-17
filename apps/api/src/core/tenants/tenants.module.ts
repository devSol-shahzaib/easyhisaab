import { Module } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module.js';
import { SignupController } from './signup.controller.js';
import { SignupService } from './signup.service.js';
import { Tenant } from './tenant.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Tenant]), UsersModule],
  controllers: [SignupController],
  // shortcut: a standalone hasher until chunk 4 brings in AuthenticationModule, which provides its own.
  providers: [
    SignupService,
    { provide: PasswordHasher, useValue: new PasswordHasher() },
  ],
})
export class TenantsModule {}
