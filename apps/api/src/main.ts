import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { configureApp } from './app.setup.js';
import { AppModule } from './app.module.js';
import type { Env } from './core/config/env.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bufferLogs: true,
});
app.useLogger(app.get(Logger));
configureApp(app);
await app.listen(
  app.get(ConfigService<Env, true>).get('PORT', { infer: true }),
);
