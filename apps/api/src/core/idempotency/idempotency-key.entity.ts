import type { IdempotencyStoredPayload } from '@nestjs/idempotency';
import { Column, Entity, Index } from 'typeorm';
import { AppEntity } from '../database/app.entity.js';

/** One idempotency key: locked while its request runs, then holding the answer to repeat. */
@Entity('idempotency_keys')
export class IdempotencyKey extends AppEntity {
  /** SHA-256 of the user id and the client's key. A long key would not fit in the unique index. */
  @Column('text', { unique: true })
  keyHash: string;

  /** Hash of the request, to notice a key that is sent again with a different one. */
  @Column('text')
  fingerprint: string;

  /** The attempt that holds the lock. Null once the request is done. */
  @Column('text', { nullable: true })
  owner: string | null;

  /** Null until the request is done. `json`, because `jsonb` refuses text that contains a null character. */
  @Column('json', { nullable: true })
  response: IdempotencyStoredPayload | null;

  /** When the lock or the answer stops counting. */
  @Index()
  @Column('timestamptz')
  expiresAt: Date;
}
