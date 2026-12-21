import { JwtService } from '@nestjs/jwt';
import { describe, expect, it } from 'vitest';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from './auth.constants';

/**
 * Mirrors the JwtModule configuration in app.module.ts: algorithm,
 * issuer, and audience are pinned on both sign and verify.
 */
describe('JWT pinning', () => {
  const secret = 'test-secret-for-jwt-pinning';
  const jwt = new JwtService({
    secret,
    signOptions: {
      algorithm: JWT_ALGORITHM,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: 900,
    },
    verifyOptions: {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    },
  });

  it('accepts a token signed with the pinned claims', async () => {
    const token = await jwt.signAsync({ sub: 1, email: 'reader@example.com' });

    await expect(jwt.verifyAsync(token)).resolves.toMatchObject({ sub: 1 });
  });

  it('rejects a token minted for another audience', async () => {
    const token = await jwt.signAsync(
      { sub: 1, email: 'reader@example.com' },
      { audience: 'some-other-service' },
    );

    await expect(jwt.verifyAsync(token)).rejects.toThrow();
  });

  it('rejects a token minted by another issuer', async () => {
    const token = await jwt.signAsync(
      { sub: 1, email: 'reader@example.com' },
      { issuer: 'some-other-service' },
    );

    await expect(jwt.verifyAsync(token)).rejects.toThrow();
  });

  it('rejects a token signed with a different algorithm', async () => {
    const token = await jwt.signAsync(
      { sub: 1, email: 'reader@example.com' },
      { algorithm: 'HS384' },
    );

    await expect(jwt.verifyAsync(token)).rejects.toThrow();
  });

  it('rejects a legacy token without issuer/audience claims', async () => {
    const legacy = new JwtService({
      secret,
      signOptions: { expiresIn: 900 },
    });
    const token = await legacy.signAsync({
      sub: 1,
      email: 'reader@example.com',
    });

    await expect(jwt.verifyAsync(token)).rejects.toThrow();
  });
});
