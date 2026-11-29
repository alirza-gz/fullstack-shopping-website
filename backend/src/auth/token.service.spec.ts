import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { TokenService } from './token.service.js';

const TEST_SECRET = 'token-service-spec-secret-that-is-long-enough-1234567890';

function createService(): TokenService {
  const jwtService = new JwtService({ secret: TEST_SECRET, signOptions: { expiresIn: '15m' } });
  return new TokenService(jwtService);
}

describe('TokenService', () => {
  it('issues verifiable access tokens with a minimal payload', async () => {
    const service = createService();
    const token = await service.generateAccessToken({
      id: '4b1f1b1e-1111-4222-8333-444455556666',
      email: 'user@example.com',
      roles: ['CUSTOMER'],
    });

    const payload = service.decodeAccessTokenPayload(token);
    expect(payload).not.toBeNull();
    expect(payload?.sub).toBe('4b1f1b1e-1111-4222-8333-444455556666');
    expect(payload?.email).toBe('user@example.com');
    expect(payload?.roles).toEqual(['CUSTOMER']);
    expect(typeof payload?.exp).toBe('number');
  });

  it('generates 64-char base64url refresh tokens with ~384 bits of entropy', () => {
    const { token } = createService().generateRefreshToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{64}$/);
  });

  it('never repeats a refresh token', () => {
    const service = createService();
    const tokens = Array.from({ length: 20 }, () => service.generateRefreshToken().token);
    expect(new Set(tokens).size).toBe(20);
  });

  it('hashes refresh tokens with SHA-256 (stable, one-way)', () => {
    const service = createService();
    const token = service.generateRefreshToken().token;

    const expected = createHash('sha256').update(token, 'utf8').digest('hex');
    expect(service.hashRefreshToken(token)).toBe(expected);
    expect(service.hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(service.hashRefreshToken(token)).not.toContain(token);
  });
});
