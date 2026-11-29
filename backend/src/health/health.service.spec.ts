import type { Mock } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HealthService } from './health.service.js';
import type { HealthStatusDetailsDto } from './dto/health.response.dto.js';

type PingMock = Mock<() => Promise<void>>;

function createService(ping: PingMock): HealthService {
  const prismaMock = { ping } as unknown as PrismaService;
  return new HealthService(prismaMock);
}

describe('HealthService', () => {
  it('reports healthy when the database responds to the connectivity probe', async () => {
    const ping = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const result = await createService(ping).check();

    expect(ping).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('ok');
    expect(result.details).toEqual<HealthStatusDetailsDto>({ app: 'up', database: 'up' });
    expect(result.version).toBe('0.1.0');
    expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(result.timestamp).toEqual(expect.any(String));
  });

  it('reports unhealthy when the database probe fails', async () => {
    const ping = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('connection refused'));
    const result = await createService(ping).check();

    expect(result.status).toBe('error');
    expect(result.details).toEqual<HealthStatusDetailsDto>({ app: 'up', database: 'down' });
    // The app process itself is still up — the endpoint maps this to HTTP 503.
    expect(result.details.app).toBe('up');
  });
});
