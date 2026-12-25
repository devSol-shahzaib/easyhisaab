import { VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Env } from './core/config/env.js';
import { ExceptionsFilter } from './core/http/exceptions.filter.js';
import { ResponseInterceptor } from './core/http/response.interceptor.js';
import { validationPipe } from './core/http/validation.js';

/** Everything that must be identical in main.ts and the e2e tests. */
export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService<Env, true>);
  // Decides whether req.ip, which rate limits count by, is read from X-Forwarded-For.
  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true }));
  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(validationPipe);
  app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
  app.useGlobalFilters(new ExceptionsFilter());
  app.enableShutdownHooks();

  if (config.get('NODE_ENV', { infer: true }) !== 'production')
    setupSwagger(app);
}

function setupSwagger(app: NestExpressApplication) {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('easyhisaab API')
      .setVersion('1')
      .addBearerAuth()
      // Swagger UI only sends the token to operations that ask for it.
      .addSecurityRequirements('bearer')
      .build(),
  );

  // Every route can fail with the same error shape, so document it once and attach it to all operations.
  document.components ??= {};
  document.components.schemas ??= {};
  document.components.schemas.ErrorResponse = {
    type: 'object',
    required: ['error'],
    properties: {
      error: {
        type: 'object',
        required: ['code', 'message'],
        properties: {
          code: { type: 'string', example: 'VALIDATION_FAILED' },
          message: { type: 'string' },
          details: {},
        },
      },
    },
  };
  const methods = ['get', 'post', 'put', 'patch', 'delete'] as const;
  for (const path of Object.values(document.paths)) {
    for (const method of methods) {
      const operation = path[method];
      if (!operation) continue;
      operation.responses.default ??= {
        description: 'Error',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
          },
        },
      };
    }
  }

  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });
}
