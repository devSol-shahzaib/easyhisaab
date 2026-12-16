import type { DataSourceOptions } from 'typeorm';
import { SnakeNamingStrategy } from './snake-naming.strategy.js';

/** Settings shared by the Nest app and the migration CLI, so the two can never disagree. */
export function databaseOptions(url: string) {
  return {
    type: 'postgres',
    url,
    namingStrategy: new SnakeNamingStrategy(),
    logging: ['error'],
  } satisfies DataSourceOptions;
}
