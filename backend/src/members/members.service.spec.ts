import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { FaceEmbedding } from './face-embedding.entity.js';
import { Member } from './member.entity.js';
import { MembersService } from './members.service.js';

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
    create: vi.fn((input: Partial<Member>) => input),
    save: vi.fn(async (input: Partial<Member>) => ({
      ...input,
      id: input.id ?? 'member-1',
      createdAt: input.createdAt ?? new Date(),
      updatedAt: input.updatedAt ?? new Date(),
    })),
    delete: vi.fn().mockResolvedValue({ affected: 1 }),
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
    repository.queryBuilder.getMany.mockResolvedValue([member()]);
    const service = makeService(repository);

    const page = await service.list();

    expect(repository.queryBuilder.orderBy).toHaveBeenCalledWith(
      'm.createdAt',
      'DESC',
    );
    expect(repository.queryBuilder.addOrderBy).toHaveBeenCalledWith(
      'm.id',
      'DESC',
    );
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe('member-id');
    expect(page.items[0]?.createdAt).toEqual(expect.any(String));
    expect(page.items[0]?.face).toBeNull();
    expect(page.nextCursor).toBeNull();
  });

  it('returns a cursor page and filters by search query', async () => {
    const repository = makeRepository();
    const newer = member({
      id: 'member-1',
      createdAt: new Date('2026-12-10T10:00:00Z'),
    });
    const older = member({
      id: 'member-2',
      createdAt: new Date('2026-12-09T10:00:00Z'),
    });
    repository.queryBuilder.getMany.mockResolvedValue([newer, older]);
    const service = makeService(repository);

    const page = await service.list({ limit: 1, q: 'amara' });

    expect(page.items.map((item) => item.id)).toEqual(['member-1']);
    expect(page.nextCursor).toEqual(expect.any(String));
    expect(repository.queryBuilder.getMany).toHaveBeenCalledWith();
    expect(repository.queryBuilder.take).toHaveBeenCalledWith(2);
    expect(repository.queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('ILIKE'),
      { q: '%amara%' },
    );
  });

  it('rejects an invalid pagination cursor', async () => {
    const service = makeService(makeRepository());

    await expect(
      service.list({ limit: 10, cursor: 'bad' }),
    ).rejects.toBeInstanceOf(BadRequestException);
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

  it('deletes the member row so related records cascade', async () => {
    const repository = makeRepository();
    repository.findOne.mockResolvedValue(member());
    const service = makeService(repository);

    await service.delete('member-id');

    expect(repository.delete).toHaveBeenCalledWith({ id: 'member-id' });
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('reports deleting a missing member as not found', async () => {
    const repository = makeRepository();
    const service = makeService(repository);

    await expect(service.delete('member-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it('reports a missing member as not found', async () => {
    const service = makeService(makeRepository());

    await expect(service.findById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
