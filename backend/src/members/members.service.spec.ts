import { ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { FaceEmbedding } from './face-embedding.entity.js';
import { Member } from './member.entity.js';
import { MembersService } from './members.service.js';

function makeRepository() {
  return {
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn().mockResolvedValue(null),
    create: vi.fn((input: Partial<Member>) => input),
    save: vi.fn(async (input: Partial<Member>) => ({
      ...input,
      id: input.id ?? 'member-1',
      createdAt: input.createdAt ?? new Date(),
      updatedAt: input.updatedAt ?? new Date(),
    })),
  };
}

function makeEmbeddingsRepository() {
  return {
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn().mockResolvedValue(null),
  };
}

function makeService(
  repository: ReturnType<typeof makeRepository>,
  embeddings = makeEmbeddingsRepository(),
) {
  return new MembersService(
    repository as unknown as Repository<Member>,
    embeddings as unknown as Repository<FaceEmbedding>,
  );
}

function member(overrides: Partial<Member> = {}): Member {
  return {
    id: 'member-id',
    fullName: 'Amara Okafor',
    identifier: 'EMP-001',
    email: 'amara@example.com',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('MembersService', () => {
  it('creates an active member and turns empty fields into null', async () => {
    const repository = makeRepository();
    const service = makeService(repository);

    const created = await service.create({
      fullName: 'Amara Okafor',
      identifier: null,
      email: null,
    });

    const persisted = repository.create.mock.calls[0]?.[0];
    expect(persisted?.identifier).toBeNull();
    expect(persisted?.email).toBeNull();
    expect(persisted?.isActive).toBe(true);
    expect(created.identifier).toBe('');
    expect(created.email).toBe('');
    expect(created.fullName).toBe('Amara Okafor');
  });

  it('lists members newest first as views', async () => {
    const repository = makeRepository();
    repository.find.mockResolvedValue([member()]);
    const service = makeService(repository);

    const list = await service.list();

    expect(repository.find).toHaveBeenCalledWith({
      order: { createdAt: 'DESC' },
    });
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe('member-id');
    expect(list[0]?.createdAt).toEqual(expect.any(String));
    expect(list[0]?.face).toBeNull();
  });

  it('rejects a duplicate identifier or email with a conflict', async () => {
    const repository = makeRepository();
    repository.save.mockRejectedValue(
      new QueryFailedError('INSERT', [], { code: '23505' } as unknown as Error),
    );
    const service = makeService(repository);

    await expect(
      service.create({ fullName: 'Amara Okafor' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('updates only the provided fields', async () => {
    const repository = makeRepository();
    repository.findOne.mockResolvedValue(member());
    const service = makeService(repository);

    const updated = await service.update('member-id', { isActive: false });

    const saved = repository.save.mock.calls[0]?.[0];
    expect(saved?.isActive).toBe(false);
    expect(saved?.fullName).toBe('Amara Okafor');
    expect(updated.isActive).toBe(false);
  });

  it('deactivates a member instead of deleting the row', async () => {
    const repository = makeRepository();
    repository.findOne.mockResolvedValue(member());
    const service = makeService(repository);

    await service.deactivate('member-id');

    const saved = repository.save.mock.calls[0]?.[0];
    expect(saved?.isActive).toBe(false);
  });

  it('does not save a member that is already inactive', async () => {
    const repository = makeRepository();
    repository.findOne.mockResolvedValue(member({ isActive: false }));
    const service = makeService(repository);

    await service.deactivate('member-id');

    expect(repository.save).not.toHaveBeenCalled();
  });

  it('reports a missing member as not found', async () => {
    const service = makeService(makeRepository());

    await expect(service.findById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
