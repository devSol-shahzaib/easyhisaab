import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Tenant } from './tenant.entity.js';

@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
  ) {}

  /** Every business, for jobs that go through all of them. */
  async ids() {
    const tenants = await this.tenants.find({ select: { id: true } });
    return tenants.map((t) => t.id);
  }
}
