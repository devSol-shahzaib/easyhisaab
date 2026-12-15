import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { RawResponse } from '../http/response.interceptor.js';

// Terminus' own response shape is what hosting platforms and uptime monitors expect, so it is not wrapped in `{ data }`.
@ApiTags('health')
@RawResponse()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthCheckService) {}

  /** The process is up and serving requests. Does not check dependencies. */
  @Get('live')
  @HealthCheck()
  live() {
    return this.health.check([]);
  }
}
