import { createHash } from 'node:crypto';
import {
  type IdempotencyAcquireResult,
  IdempotencyStorage,
  type IdempotencyStore,
  type IdempotencyStoredPayload,
} from '@nestjs/idempotency';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThan, type Repository } from 'typeorm';
import { IdempotencyKey } from './idempotency-key.entity.js';

/** Keeps the keys of `@nestjs/idempotency` in Postgres. The rules for each method are on `IdempotencyStore`. */
@Injectable()
export class PostgresIdempotencyStore implements IdempotencyStore {
  constructor(
    @InjectRepository(IdempotencyKey)
    private readonly keys: Repository<IdempotencyKey>,
    storage: IdempotencyStorage,
  ) {
    storage.registerSource(this);
  }

  async acquire(
    key: string,
    owner: string,
    fingerprint: string,
    lockTtl: number,
  ): Promise<IdempotencyAcquireResult> {
    const keyHash = hash(key);
    for (;;) {
      // Frees this key if it has expired, and clears out every other expired one.
      await this.keys.delete({ expiresAt: LessThanOrEqual(new Date()) });
      // The unique index decides, so only one of several requests at the same time gets the lock.
      const inserted = await this.keys
        .createQueryBuilder()
        .insert()
        .values({ keyHash, owner, fingerprint, expiresAt: fromNow(lockTtl) })
        .orIgnore()
        .execute();
      if ((inserted.raw as unknown[]).length) return { state: 'acquired' };

      const found = await this.keys.findOneBy({ keyHash });
      if (found?.response)
        return {
          state: 'completed',
          fingerprint: found.fingerprint,
          response: found.response,
        };
      if (found) return { state: 'in-flight', fingerprint: found.fingerprint };
      // Released between the insert and the read, so the key is free: try again.
    }
  }

  async complete(
    key: string,
    owner: string,
    response: IdempotencyStoredPayload,
    ttl: number,
  ) {
    const { affected } = await this.keys.update(liveLock(key, owner), {
      owner: null,
      // TypeORM cannot type a field that is `unknown`, such as the body in here.
      response: response as object,
      expiresAt: fromNow(ttl),
    });
    return affected === 1;
  }

  async release(key: string, owner: string) {
    const { affected } = await this.keys.delete(liveLock(key, owner));
    return affected === 1;
  }

  async extend(key: string, owner: string, lockTtl: number) {
    const { affected } = await this.keys.update(liveLock(key, owner), {
      expiresAt: fromNow(lockTtl),
    });
    return affected === 1;
  }
}

const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const fromNow = (ms: number) => new Date(Date.now() + ms);
const liveLock = (key: string, owner: string) => ({
  keyHash: hash(key),
  owner,
  expiresAt: MoreThan(new Date()),
});
