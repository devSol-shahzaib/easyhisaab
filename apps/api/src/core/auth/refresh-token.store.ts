import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, type Repository } from 'typeorm';
import { RefreshToken, RefreshTokenFamily } from './refresh-token.entity.js';

/** Keeps the refresh tokens of `TokenService` in Postgres. The rules for each method are on `RefreshTokenStore`. */
@Injectable()
export class PostgresRefreshTokenStore implements RefreshTokenStore {
  constructor(
    @InjectRepository(RefreshToken)
    private readonly tokens: Repository<RefreshToken>,
    @InjectRepository(RefreshTokenFamily)
    private readonly families: Repository<RefreshTokenFamily>,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const token = await this.tokens.findOne({
      where: { tokenHash: id },
      relations: { family: true },
    });
    if (!token) return undefined;
    return {
      id: token.tokenHash,
      familyId: token.family.key,
      userId: token.family.userId,
      createdAt: token.createdAt,
      expiresAt: token.expiresAt,
      familyExpiresAt: token.family.expiresAt,
      ...(token.usedAt && { usedAt: token.usedAt }),
      ...(token.claims && { claims: token.claims }),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord) {
    // Expired logins are deleted for real, not soft-deleted: nothing can use them again. Their tokens go with them.
    await this.families.delete({
      expiresAt: LessThanOrEqual(record.createdAt),
    });
    await this.families.manager.transaction(async (em) => {
      // The first token of a login creates the family; later ones find it there and must not touch revokedAt.
      await em
        .createQueryBuilder()
        .insert()
        .into(RefreshTokenFamily)
        .values({
          key: record.familyId,
          userId: record.userId,
          expiresAt: record.familyExpiresAt,
        })
        .orIgnore()
        .execute();
      const family = await em.findOneByOrFail(RefreshTokenFamily, {
        key: record.familyId,
      });
      await em.save(
        em.create(RefreshToken, {
          tokenHash: record.id,
          familyId: family.id,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          usedAt: record.usedAt,
          claims: record.claims,
        }),
      );
    });
  }

  async markRefreshTokenUsed(id: string, at: Date) {
    // One conditional update, so only one of several requests at the same time can win.
    const { affected } = await this.tokens.update(
      { tokenHash: id, usedAt: IsNull() },
      { usedAt: at },
    );
    return affected === 1;
  }

  async revokeRefreshTokenFamily(familyId: string) {
    await this.families.update(
      { key: familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  async isRefreshTokenFamilyRevoked(familyId: string) {
    const family = await this.families.findOneBy({ key: familyId });
    return !!family?.revokedAt;
  }

  async revokeUserRefreshTokens(userId: string) {
    await this.families.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
