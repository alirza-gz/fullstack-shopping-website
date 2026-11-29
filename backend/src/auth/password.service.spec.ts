import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes passwords as Argon2id and verifies them', async () => {
    const hash = await service.hash('Str0ngPass');

    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await service.verify(hash, 'Str0ngPass')).toBe(true);
  });

  it('rejects wrong passwords', async () => {
    const hash = await service.hash('Str0ngPass');

    expect(await service.verify(hash, 'WrongPass1')).toBe(false);
  });

  it('produces a different hash for the same password every time (unique salt)', async () => {
    const [hashA, hashB] = await Promise.all([
      service.hash('Str0ngPass'),
      service.hash('Str0ngPass'),
    ]);

    expect(hashA).not.toBe(hashB);
  });

  it('resolves to false for corrupt hashes instead of throwing', async () => {
    expect(await service.verify('not-a-hash', 'Str0ngPass')).toBe(false);
  });
});
