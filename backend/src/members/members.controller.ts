import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../authorization/jwt-auth.guard.js';
import { Roles } from '../authorization/roles.decorator.js';
import { RolesGuard } from '../authorization/roles.guard.js';
import {
  checkFaceSchema,
  enrollFaceSchema,
  type CheckFaceBody,
  type EnrollFaceBody,
} from './face-embedding.schemas.js';
import {
  FaceEmbeddingsService,
  type FaceDuplicate,
  type FaceSummary,
} from './face-embeddings.service.js';
import {
  createMemberSchema,
  memberIdSchema,
  updateMemberSchema,
  type CreateMemberBody,
  type UpdateMemberBody,
} from './member.schemas.js';
import { MembersService, type MemberView } from './members.service.js';

@Controller('members')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class MembersController {
  constructor(
    private readonly members: MembersService,
    private readonly faces: FaceEmbeddingsService,
  ) {}

  @Get()
  list(): Promise<MemberView[]> {
    return this.members.list();
  }

  @Post()
  create(
    @Body({ schema: createMemberSchema }) body: CreateMemberBody,
  ): Promise<MemberView> {
    return this.members.create(body);
  }

  @Get(':id')
  findOne(
    @Param('id', { schema: memberIdSchema }) id: string,
  ): Promise<MemberView> {
    return this.members.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: memberIdSchema }) id: string,
    @Body({ schema: updateMemberSchema }) body: UpdateMemberBody,
  ): Promise<MemberView> {
    return this.members.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', { schema: memberIdSchema }) id: string,
  ): Promise<void> {
    await this.members.deactivate(id);
  }

  @Post('embeddings/check')
  checkFace(
    @Body({ schema: checkFaceSchema }) body: CheckFaceBody,
  ): Promise<FaceDuplicate | null> {
    return this.faces.checkDuplicate(body);
  }

  @Post(':id/embeddings')
  enrollFace(
    @Param('id', { schema: memberIdSchema }) id: string,
    @Body({ schema: enrollFaceSchema }) body: EnrollFaceBody,
  ): Promise<FaceSummary> {
    return this.faces.enroll(id, body);
  }

  @Get(':id/embeddings')
  face(
    @Param('id', { schema: memberIdSchema }) id: string,
  ): Promise<FaceSummary | null> {
    return this.faces.summaryFor(id);
  }

  @Delete(':id/embeddings')
  @HttpCode(204)
  async removeFace(
    @Param('id', { schema: memberIdSchema }) id: string,
  ): Promise<void> {
    await this.faces.remove(id);
  }
}
