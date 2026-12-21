import { Column, Entity } from 'typeorm';
import { AppEntity } from '../database/app.entity.js';

/** A business using the app. Every tenant-scoped row points at one of these. */
@Entity('tenants')
export class Tenant extends AppEntity {
  @Column('text')
  name: string;

  /** ISO 4217 code. All money for this tenant is stored in its smallest unit. */
  @Column({ type: 'char', length: 3, default: 'PKR' })
  currency: string;
}
