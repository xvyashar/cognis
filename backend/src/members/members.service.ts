import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import {
  DEFAULT_PAGE_SIZE,
  encodeCursor,
  likePattern,
  pageOf,
  parseCursorDate,
  parseCursorId,
  readCursor,
  type Paginated,
} from '../database/pagination.js';
import { isUniqueViolation } from '../database/query-errors.js';
import { FaceEmbedding } from './face-embedding.entity.js';
import { toFaceSummary, type FaceSummary } from './face-embeddings.service.js';
import { Member } from './member.entity.js';
import type {
  CreateMemberBody,
  ListMembersQuery,
  UpdateMemberBody,
} from './member.schemas.js';

export type MemberView = {
  id: string;
  fullName: string;
  identifier: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  face: FaceSummary | null;
};

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(Member)
    private readonly members: Repository<Member>,
    @InjectRepository(FaceEmbedding)
    private readonly embeddings: Repository<FaceEmbedding>,
  ) {}

  async list(
    query: ListMembersQuery = { limit: DEFAULT_PAGE_SIZE },
  ): Promise<Paginated<MemberView>> {
    const cursor = readCursor(query.cursor, ['createdAt', 'id']);
    const builder = this.members
      .createQueryBuilder('m')
      .orderBy('m.createdAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .take(query.limit + 1);

    if (cursor) {
      builder.andWhere(
        '(m.created_at < :createdAt OR (m.created_at = :createdAt AND m.id < :id))',
        {
          createdAt: parseCursorDate(cursor.createdAt),
          id: parseCursorId(cursor.id),
        },
      );
    }

    if (query.q) {
      builder.andWhere(
        "(m.full_name ILIKE :q ESCAPE '\\' OR m.identifier ILIKE :q ESCAPE '\\' OR m.email ILIKE :q ESCAPE '\\')",
        { q: likePattern(query.q) },
      );
    }

    const rows = await builder.getMany();
    const page = pageOf(rows, query.limit, (member) =>
      encodeCursor({
        createdAt: member.createdAt.toISOString(),
        id: member.id,
      }),
    );
    const ids = page.items.map((member) => member.id);
    const faces = ids.length
      ? await this.embeddings.find({
          where: { memberId: In(ids) },
          select: {
            memberId: true,
            model: true,
            quality: true,
            createdAt: true,
          },
        })
      : [];
    const faceByMember = new Map(
      faces.map((face) => [face.memberId, toFaceSummary(face)]),
    );

    return {
      items: page.items.map((member) =>
        toMemberView(member, faceByMember.get(member.id) ?? null),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async findOne(id: string): Promise<MemberView> {
    return toMemberView(await this.findById(id), await this.faceSummary(id));
  }

  async findById(id: string): Promise<Member> {
    const member = await this.members.findOne({ where: { id } });
    if (!member) throw new NotFoundException('Member not found.');
    return member;
  }

  async create(input: CreateMemberBody): Promise<MemberView> {
    const saved = await this.save(
      this.members.create({
        fullName: input.fullName,
        identifier: input.identifier ?? null,
        email: input.email ?? null,
        isActive: true,
      }),
    );

    return toMemberView(saved);
  }

  async update(id: string, input: UpdateMemberBody): Promise<MemberView> {
    const member = await this.findById(id);

    if (input.fullName !== undefined) member.fullName = input.fullName;
    if (input.identifier !== undefined) member.identifier = input.identifier;
    if (input.email !== undefined) member.email = input.email;
    if (input.isActive !== undefined) member.isActive = input.isActive;

    return toMemberView(await this.save(member), await this.faceSummary(id));
  }

  /** Hard delete; database cascades remove face data, event memberships and attendance. */
  async delete(id: string): Promise<void> {
    const member = await this.findById(id);
    await this.members.delete({ id: member.id });
  }

  private async faceSummary(id: string): Promise<FaceSummary | null> {
    const row = await this.embeddings.findOne({ where: { memberId: id } });
    return row ? toFaceSummary(row) : null;
  }

  private async save(member: Member): Promise<Member> {
    try {
      return await this.members.save(member);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Another member already uses this identifier or email.',
        );
      }
      throw error;
    }
  }
}

export function toMemberView(
  member: Member,
  face: FaceSummary | null = null,
): MemberView {
  return {
    id: member.id,
    fullName: member.fullName,
    identifier: member.identifier ?? '',
    email: member.email ?? '',
    isActive: member.isActive,
    createdAt: member.createdAt.toISOString(),
    updatedAt: member.updatedAt.toISOString(),
    face,
  };
}
