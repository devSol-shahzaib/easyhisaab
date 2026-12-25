import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiData } from '../http/api-data.decorator.js';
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

  /** Who changed what in the business: the latest 50 changes, newest first. Owner only. */
  @Can(AuditLogPolicy, 'read')
  @Get()
  @ApiData(z.array(auditLogSchema))
  async list(@Query({ schema: auditLogQuerySchema }) query: AuditLogQuery) {
    return z.array(auditLogSchema).parse(await this.logs.list(query));
  }
}
