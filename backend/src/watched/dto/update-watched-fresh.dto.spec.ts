import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateWatchedFreshDto } from './update-watched-fresh.dto';

async function parse(body: unknown) {
  const dto = plainToInstance(UpdateWatchedFreshDto, body);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return { dto, errors };
}

describe('UpdateWatchedFreshDto (strict ValidationPipe shape)', () => {
  it('accepts the current frontend payload: fresh only', async () => {
    const { errors } = await parse({ fresh: false });
    expect(errors).toHaveLength(0);
  });

  it('accepts the legacy payload with watchedAt (regression: it used to 400 and "Watched before" silently did nothing)', async () => {
    const before = await parse({ fresh: false, watchedAt: null });
    expect(before.errors).toHaveLength(0);
    const just = await parse({
      fresh: true,
      watchedAt: '2027-01-01T12:00:00.000Z',
    });
    expect(just.errors).toHaveLength(0);
  });

  it('rejects unknown fields and non-boolean fresh', async () => {
    expect(
      (await parse({ fresh: false, nope: 1 })).errors.length,
    ).toBeGreaterThan(0);
    expect((await parse({ fresh: 'false' })).errors.length).toBeGreaterThan(0);
    expect((await parse({ watchedAt: null })).errors.length).toBeGreaterThan(0);
  });
});
