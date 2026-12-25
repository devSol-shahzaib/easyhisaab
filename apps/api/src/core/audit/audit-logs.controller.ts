import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiPage } from '../http/pagination.js';
import { AuditLogPolicy } from './audit-log.policy.js';
import {
  type AuditLogQuery,
  auditLogQuerySchema,
  auditLogSchema,
} from './audit-logs.schema.js';
import { AuditLogsService } from './audit-logs.service.js';

@ApiTags('audit-logs')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly logs: AuditLogsService) {}

  /** Who changed what in the business: newest change first. Owner only. */
  @Can(AuditLogPolicy, 'read')
  @Get()
  @ApiPage(auditLogSchema)
  async list(@Query({ schema: auditLogQuerySchema }) query: AuditLogQuery) {
    return (await this.logs.list(query)).parse(auditLogSchema);
  }
}
