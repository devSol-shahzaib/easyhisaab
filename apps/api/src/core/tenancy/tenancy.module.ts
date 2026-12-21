import { type DynamicModule, Inject, Module } from '@nestjs/common';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { TenantRepository } from './tenant.repository.js';
import type { TenantScopedEntity } from './tenant-scoped.entity.js';

type EntityClass = abstract new () => TenantScopedEntity;

const tokenFor = (entity: EntityClass) => `TenantRepository<${entity.name}>`;

/** Injects the TenantRepository registered with TenancyModule.forFeature(). */
export const InjectTenantRepository = (entity: EntityClass) =>
  Inject(tokenFor(entity));

@Module({})
export class TenancyModule {
  /** Registers the entities with TypeORM and provides a TenantRepository for each. */
  static forFeature(entities: EntityClass[]): DynamicModule {
    const providers = entities.map((entity) => ({
      provide: tokenFor(entity),
      inject: [getRepositoryToken(entity)],
      useFactory: (repo: Repository<TenantScopedEntity>) =>
        new TenantRepository(repo),
    }));
    return {
      module: TenancyModule,
      imports: [TypeOrmModule.forFeature(entities)],
      providers,
      exports: providers,
    };
  }
}
