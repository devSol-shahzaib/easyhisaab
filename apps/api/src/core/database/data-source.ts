import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.js';
import { databaseOptions } from './database.options.js';

// Used only by the TypeORM CLI (migration scripts), always from the compiled dist/ folder.
const root = join(import.meta.dirname, '../..');

export default new DataSource({
  ...databaseOptions(validateEnv(process.env).DATABASE_URL),
  entities: [join(root, '**/*.entity.js')],
  migrations: [join(root, 'migrations/*.js')],
});
