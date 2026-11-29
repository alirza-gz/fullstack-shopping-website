import { HttpStatus, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { expect, vi, type Mock } from 'vitest';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AppConfigService } from '../src/config/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

type PingMock = Mock<() => Promise<void>>;

/** Deterministic PrismaService replacement — the suite never touches a real database. */
class PrismaServiceMock {
  ping: PingMock = vi.fn<() => Promise<void>>();
  $connect: PingMock = vi.fn<() => Promise<void>>();
  $disconnect: PingMock = vi.fn<() => Promise<void>>();
}

describe('App (e2e)', () => {
  let app: INestApplication;
  const prismaMock = new PrismaServiceMock();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    // The global prefix is normally applied by main.ts; apply it here so the
    // test server mirrors the production routing (main.ts is not executed).
    const appConfig = moduleRef.get(AppConfigService, { strict: false });
    app.setGlobalPrefix(appConfig.config.apiPrefix);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/v1/health', () => {
    it('returns 200 and the success envelope when the database is reachable', async () => {
      prismaMock.ping.mockResolvedValue(undefined);

      const response = await request(app.getHttpServer()).get('/api/v1/health');

      expect(response.status).toBe(HttpStatus.OK);
      expect(response.body).toMatchObject({
        success: true,
        data: {
          status: 'ok',
          details: { app: 'up', database: 'up' },
          version: '0.1.0',
        },
      });
      expect(typeof response.body.data.uptimeSeconds).toBe('number');
      expect(response.body.meta.requestId).toEqual(expect.any(String));
      expect(response.body.meta.timestamp).toEqual(expect.any(String));
    });

    it('returns 503 and the error envelope when the database is unreachable', async () => {
      prismaMock.ping.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432'));

      const response = await request(app.getHttpServer()).get('/api/v1/health');

      expect(response.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(response.body.error.details).toEqual({ app: 'up', database: 'down' });
      expect(response.body.meta.requestId).toEqual(expect.any(String));
    });
  });

  describe('unknown route', () => {
    it('returns 404 in the standard error envelope', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/does-not-exist');

      expect(response.status).toBe(HttpStatus.NOT_FOUND);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('NOT_FOUND');
      expect(response.body.error.message).toContain('does-not-exist');
    });
  });
});
