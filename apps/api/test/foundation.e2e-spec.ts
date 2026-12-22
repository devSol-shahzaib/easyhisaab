import { Public } from '@nestjs/authentication';
import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import { createTestApp } from './app.js';

const echoSchema = z.object({ name: z.string().min(1), qty: z.number().int() });

@Public()
@Controller('test')
class TestController {
  @Get('ok')
  ok() {
    return { hello: 'world' };
  }

  @Post('echo')
  echo(@Body({ schema: echoSchema }) body: z.infer<typeof echoSchema>) {
    return body;
  }

  @Get('boom')
  boom() {
    throw new Error('secret internal detail');
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

describe('foundation (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp([TestModule]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health/live returns the Terminus shape, not wrapped', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);
    expect(res.body).toMatchObject({ status: 'ok' });
    expect(res.body).not.toHaveProperty('data');
  });

  it('wraps handler results in { data }', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/test/ok')
      .expect(200);
    expect(res.body).toEqual({ data: { hello: 'world' } });
  });

  it('only serves routes under /api/v1', async () => {
    await request(app.getHttpServer()).get('/api/health/live').expect(404);
    await request(app.getHttpServer()).get('/health/live').expect(404);
  });

  it('returns NOT_FOUND in the error format for unknown routes', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/nope')
      .expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects an invalid body with VALIDATION_FAILED and per-field details', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/test/echo')
      .send({ name: '', qty: 1.5 })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(
      res.body.error.details.map((d: { path: string }) => d.path).sort(),
    ).toEqual(['name', 'qty']);
  });

  it('accepts a valid body', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/test/echo')
      .send({ name: 'Rice', qty: 2 })
      .expect(201);
    expect(res.body).toEqual({ data: { name: 'Rice', qty: 2 } });
  });

  it('returns BAD_REQUEST for malformed JSON', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/test/echo')
      .set('content-type', 'application/json')
      .send('{bad')
      .expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('hides unexpected errors behind INTERNAL_ERROR', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/test/boom')
      .expect(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
  });

  it('sets security headers and echoes the request id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('x-request-id', 'trace-42');
    expect(res.headers['x-request-id']).toBe('trace-42');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('serves the OpenAPI document with the shared error response', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    expect(res.body.paths).toHaveProperty('/api/v1/health/live');
    expect(res.body.components.schemas).toHaveProperty('ErrorResponse');
    expect(
      res.body.paths['/api/v1/test/ok'].get.responses.default,
    ).toBeDefined();
  });
});
