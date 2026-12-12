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
  createMemberSchema,
  memberIdSchema,
  updateMemberSchema,
  type CreateMemberBody,
  type UpdateMemberBody,
} from './member.schemas.js';
import {
  MembersService,
  toMemberView,
  type MemberView,
} from './members.service.js';

@Controller('members')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class MembersController {
  constructor(private readonly members: MembersService) {}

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
  async findOne(
    @Param('id', { schema: memberIdSchema }) id: string,
  ): Promise<MemberView> {
    return toMemberView(await this.members.findById(id));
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
}
