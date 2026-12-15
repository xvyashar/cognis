import { ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { Device } from './device.entity.js';
import { deviceTokenPreview, hashDeviceToken } from './device-token.js';
import { DevicesService } from './devices.service.js';

function makeRepository() {
  const queryBuilder = {
    orderBy: vi.fn(),
    addOrderBy: vi.fn(),
    take: vi.fn(),
    andWhere: vi.fn(),
    getMany: vi.fn().mockResolvedValue([]),
  };
  queryBuilder.orderBy.mockReturnValue(queryBuilder);
  queryBuilder.addOrderBy.mockReturnValue(queryBuilder);
  queryBuilder.take.mockReturnValue(queryBuilder);
  queryBuilder.andWhere.mockReturnValue(queryBuilder);

  return {
    queryBuilder,
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn().mockResolvedValue(null),
    createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    create: vi.fn((input: Partial<Device>) => input),
    save: vi.fn(async (input: Partial<Device>) => ({
      ...input,
      id: input.id ?? 'device-1',
      createdAt: input.createdAt ?? new Date(),
      updatedAt: input.updatedAt ?? new Date(),
    })),
    remove: vi.fn().mockResolvedValue(undefined),
  };
}

function makeService(repository: ReturnType<typeof makeRepository>) {
  return new DevicesService(repository as unknown as Repository<Device>);
}

function device(overrides: Partial<Device> = {}): Device {
  return {
    id: 'device-id',
    name: 'Front desk kiosk',
    description: '',
    tokenHash: hashDeviceToken('cgn_previous'),
    tokenLast4: 'ious',
    tokenIssuedAt: new Date(),
    tokenValidityDays: 30,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('DevicesService', () => {
  it('returns the plaintext token once and stores only its hash', async () => {
    const repository = makeRepository();
    const service = makeService(repository);

    const issued = await service.create({
      name: 'Front desk kiosk',
      description: 'Lobby',
      tokenValidityDays: 30,
    });

    const persisted = repository.create.mock.calls[0]?.[0];
    expect(issued.accessToken.startsWith('cgn_')).toBe(true);
    expect(persisted?.tokenHash).toBe(hashDeviceToken(issued.accessToken));
    expect(persisted?.tokenLast4).toBe(issued.accessToken.slice(-4));
    expect(JSON.stringify(persisted)).not.toContain(issued.accessToken);
    expect(issued.device.tokenPreview).toBe(
      deviceTokenPreview(issued.accessToken.slice(-4)),
    );
  });

  it('rejects a duplicate device name with a conflict', async () => {
    const repository = makeRepository();
    repository.save.mockRejectedValue(
      new QueryFailedError('INSERT', [], { code: '23505' } as unknown as Error),
    );
    const service = makeService(repository);

    await expect(
      service.create({ name: 'Kiosk', description: '', tokenValidityDays: 30 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('finds a device by a non-expired token', async () => {
    const repository = makeRepository();
    const current = device({ tokenHash: hashDeviceToken('cgn_current') });
    repository.findOne.mockResolvedValue(current);
    const service = makeService(repository);

    await expect(service.findByAccessToken('cgn_current')).resolves.toBe(
      current,
    );
  });

  it('rejects an expired device token', async () => {
    const repository = makeRepository();
    repository.findOne.mockResolvedValue(
      device({
        tokenIssuedAt: new Date(Date.now() - 10 * 86_400_000),
        tokenValidityDays: 1,
      }),
    );
    const service = makeService(repository);

    await expect(service.findByAccessToken('cgn_current')).resolves.toBeNull();
  });

  it('replaces the token hash when rotating', async () => {
    const repository = makeRepository();
    const current = device({ tokenHash: hashDeviceToken('cgn_previous') });
    repository.findOne.mockResolvedValue(current);
    const service = makeService(repository);

    const issued = await service.rotateToken(current.id);

    const saved = repository.save.mock.calls[0]?.[0];
    expect(saved?.tokenHash).toBe(hashDeviceToken(issued.accessToken));
    expect(saved?.tokenHash).not.toBe(hashDeviceToken('cgn_previous'));
  });

  it('reports a missing device as not found', async () => {
    const service = makeService(makeRepository());

    await expect(service.findById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists devices in cursor pages newest first', async () => {
    const repository = makeRepository();
    const newer = device({
      id: 'device-1',
      createdAt: new Date('2026-12-10T10:00:00Z'),
    });
    const older = device({
      id: 'device-2',
      createdAt: new Date('2026-12-09T10:00:00Z'),
    });
    repository.queryBuilder.getMany.mockResolvedValue([newer, older]);
    const service = makeService(repository);

    const page = await service.list({ limit: 1, q: 'kiosk' });

    expect(page.items.map((item) => item.id)).toEqual(['device-1']);
    expect(page.nextCursor).toEqual(expect.any(String));
    expect(repository.queryBuilder.orderBy).toHaveBeenCalledWith(
      'd.createdAt',
      'DESC',
    );
    expect(repository.queryBuilder.take).toHaveBeenCalledWith(2);
    expect(repository.queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('ILIKE'),
      { q: '%kiosk%' },
    );
  });
});
