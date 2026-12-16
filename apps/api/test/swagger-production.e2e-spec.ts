import request from 'supertest';

describe('swagger in production (e2e)', () => {
  it('is not served when NODE_ENV=production', async () => {
    // ConfigModule reads the env when AppModule is imported, so set it before the import.
    vi.stubEnv('NODE_ENV', 'production');
    const { createTestApp } = await import('./app.js');
    const app = await createTestApp();
    await request(app.getHttpServer()).get('/api/docs-json').expect(404);
    await request(app.getHttpServer()).get('/api/docs').expect(404);
    await app.close();
    vi.unstubAllEnvs();
  });
});
