import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './app.js';

describe('rate limits (e2e)', () => {
  let app: NestExpressApplication;

  // An empty body fails validation, but the limit counts it first.
  const post = (path: string, forwardedFor = '203.0.113.1') =>
    request(app.getHttpServer())
      .post(`/api/v1${path}`)
      .set('x-forwarded-for', forwardedFor)
      .send({});

  // A new app for each test starts with no requests counted.
  beforeEach(async () => {
    app = await createTestApp([], { rateLimits: true });
  });
  afterEach(() => app.close());

  it.each([
    ['/auth/login', 10],
    ['/invites/accept', 10],
    ['/signup', 5],
  ])('POST %s allows %i requests a minute', async (path, limit) => {
    for (let i = 0; i < limit; i++) await post(path).expect(400);

    const res = await post(path).expect(429);
    expect(res.body).toEqual({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many requests, try again later',
      },
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
  });

  it('counts each route on its own', async () => {
    for (let i = 0; i < 6; i++) await post('/signup');
    await post('/signup').expect(429);
    await post('/auth/login').expect(400);
  });

  it('gives other routes 300, and counts requests without a token', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .expect(401);
    expect(res.headers['x-ratelimit-limit']).toBe('300');
    expect(res.headers['x-ratelimit-remaining']).toBe('299');
  });

  it('never limits health checks', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);
    expect(res.headers).not.toHaveProperty('x-ratelimit-limit');
  });

  it('ignores X-Forwarded-For unless a proxy is trusted', async () => {
    for (let i = 0; i < 5; i++) await post('/signup', `203.0.113.${i}`);
    await post('/signup', '203.0.113.99').expect(429);
  });

  it('counts by the address the trusted proxy saw', async () => {
    app.set('trust proxy', 1);
    for (let i = 0; i < 6; i++) await post('/signup', '203.0.113.1');
    await post('/signup', '203.0.113.1').expect(429);
    await post('/signup', '203.0.113.2').expect(400);
    // The client wrote the first address itself; the proxy added the last one.
    await post('/signup', '198.51.100.7, 203.0.113.1').expect(429);
  });
});
