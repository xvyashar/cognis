import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { FaceEmbedding } from './face-embedding.entity.js';
import { FaceEmbeddingsService } from './face-embeddings.service.js';
import { Member } from './member.entity.js';

const input = {
  embedding: Array.from({ length: 128 }, () => 0.1),
  model: 'sface-2021dec-int8' as const,
  quality: 90,
  source: 'upload' as const,
};

function makeService(existing: FaceEmbedding | null) {
  const embeddings = {
    findOne: vi.fn().mockResolvedValue(existing),
    create: vi.fn((value: Partial<FaceEmbedding>) => ({ ...value })),
    save: vi.fn(async (value: Partial<FaceEmbedding>) => value),
    delete: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const members = {
    exists: vi.fn().mockResolvedValue(true),
  };
  const service = new FaceEmbeddingsService(
    embeddings as unknown as Repository<FaceEmbedding>,
    members as unknown as Repository<Member>,
  );
  return { service, embeddings };
}

describe('FaceEmbeddingsService', () => {
  it('replaces an enrolled face and keeps the original createdAt', async () => {
    const createdAt = new Date('2026-12-01T10:00:00Z');
    const existing = {
      id: 'face-1',
      memberId: 'member-1',
      model: 'sface-2021dec-int8' as const,
      quality: 80,
      source: 'camera',
      createdAt,
    } as FaceEmbedding;
    const { service, embeddings } = makeService(existing);

    const summary = await service.enroll('member-1', input);

    expect(embeddings.create).not.toHaveBeenCalled();
    expect(summary.model).toBe(input.model);
    expect(summary.quality).toBe(input.quality);
    expect(summary.createdAt).toBe(createdAt.toISOString());
    const saved = embeddings.save.mock.calls[0]?.[0];
    expect(saved?.id).toBe('face-1');
    expect(saved?.embedding).toEqual(input.embedding);
    expect(saved?.source).toBe('upload');
  });

  it('creates a new face when the member has none', async () => {
    const { service, embeddings } = makeService(null);
    embeddings.save.mockImplementation(
      async (value: Partial<FaceEmbedding>) => ({
        ...value,
        id: 'face-1',
        createdAt: new Date('2026-12-18T10:00:00Z'),
      }),
    );

    const summary = await service.enroll('member-1', input);

    expect(embeddings.create).toHaveBeenCalledWith({ memberId: 'member-1' });
    expect(summary.createdAt).toBe('2026-12-18T10:00:00.000Z');
  });
});
