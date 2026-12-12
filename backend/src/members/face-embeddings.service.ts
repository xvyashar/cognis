import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { FaceEmbedding } from './face-embedding.entity.js';
import type {
  CheckFaceBody,
  EnrollFaceBody,
} from './face-embedding.schemas.js';
import { FACE_DUPLICATE_SIMILARITY } from './face-model.js';
import { Member } from './member.entity.js';

export type FaceSummary = {
  model: string;
  quality: number | null;
  createdAt: string;
};

export type FaceDuplicate = {
  memberId: string;
  memberName: string;
  score: number;
};

type DuplicateRow = {
  memberId: string;
  memberName: string;
  score: number;
};

@Injectable()
export class FaceEmbeddingsService {
  constructor(
    @InjectRepository(FaceEmbedding)
    private readonly embeddings: Repository<FaceEmbedding>,
    @InjectRepository(Member)
    private readonly members: Repository<Member>,
  ) {}

  async summaryFor(memberId: string): Promise<FaceSummary | null> {
    await this.requireMember(memberId);
    return this.findSummary(memberId);
  }

  async findSummary(memberId: string): Promise<FaceSummary | null> {
    const row = await this.embeddings.findOne({ where: { memberId } });
    return row ? toFaceSummary(row) : null;
  }

  async enroll(memberId: string, input: EnrollFaceBody): Promise<FaceSummary> {
    await this.requireMember(memberId);
    const existing = await this.embeddings.findOne({ where: { memberId } });

    const saved = await this.embeddings.save(
      this.embeddings.create({
        id: existing?.id,
        memberId,
        embedding: input.embedding,
        model: input.model,
        quality: input.quality,
        source: input.source,
      }),
    );

    return toFaceSummary(saved);
  }

  async remove(memberId: string): Promise<void> {
    await this.requireMember(memberId);
    await this.embeddings.delete({ memberId });
  }

  async checkDuplicate(input: CheckFaceBody): Promise<FaceDuplicate | null> {
    const vector = `[${input.embedding.join(',')}]`;
    const rows = (await this.embeddings.query(
      `SELECT fe."member_id" AS "memberId", m."full_name" AS "memberName",
              1 - (fe."embedding" <=> $1::vector) AS "score"
       FROM "face_embeddings" fe
       JOIN "members" m ON m."id" = fe."member_id"
       WHERE ($2::uuid IS NULL OR fe."member_id" <> $2::uuid)
       ORDER BY fe."embedding" <=> $1::vector
       LIMIT 1`,
      [vector, input.excludeMemberId ?? null],
    )) as DuplicateRow[];

    const best = rows[0];
    if (!best || best.score < FACE_DUPLICATE_SIMILARITY) return null;

    return {
      memberId: best.memberId,
      memberName: best.memberName,
      score: best.score,
    };
  }

  private async requireMember(memberId: string): Promise<void> {
    const exists = await this.members.exists({ where: { id: memberId } });
    if (!exists) throw new NotFoundException('Member not found.');
  }
}

export function toFaceSummary(row: FaceEmbedding): FaceSummary {
  return {
    model: row.model,
    quality: row.quality,
    createdAt: row.createdAt.toISOString(),
  };
}
