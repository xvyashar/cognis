import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { isUniqueViolation } from '../database/query-errors.js';
import { FaceEmbedding } from './face-embedding.entity.js';
import { toFaceSummary, type FaceSummary } from './face-embeddings.service.js';
import { Member } from './member.entity.js';
import type { CreateMemberBody, UpdateMemberBody } from './member.schemas.js';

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

  async list(): Promise<MemberView[]> {
    const members = await this.members.find({ order: { createdAt: 'DESC' } });
    const faces = await this.embeddings.find({
      select: {
        memberId: true,
        model: true,
        quality: true,
        createdAt: true,
      },
    });
    const faceByMember = new Map(
      faces.map((face) => [face.memberId, toFaceSummary(face)]),
    );

    return members.map((member) =>
      toMemberView(member, faceByMember.get(member.id) ?? null),
    );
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

  /** Soft delete: the row stays so attendance history keeps its member. */
  async deactivate(id: string): Promise<void> {
    const member = await this.findById(id);
    if (!member.isActive) return;

    member.isActive = false;
    await this.save(member);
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
