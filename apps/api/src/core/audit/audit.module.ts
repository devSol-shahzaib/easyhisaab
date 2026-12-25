import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { AuditLog } from './audit-log.entity.js';
import { AuditLogPolicy } from './audit-log.policy.js';
import { AuditLogsController } from './audit-logs.controller.js';
import { AuditLogsService } from './audit-logs.service.js';

@Module({
  imports: [TenancyModule.forFeature([AuditLog])],
  controllers: [AuditLogsController],
  providers: [AuditLogPolicy, AuditLogsService],
})
export class AuditModule {}
