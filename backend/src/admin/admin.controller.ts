import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../authorization/current-user.decorator.js';
import { JwtAuthGuard } from '../authorization/jwt-auth.guard.js';
import type { AdminPrincipal } from '../authorization/principal.js';
import { Roles } from '../authorization/roles.decorator.js';
import { RolesGuard } from '../authorization/roles.guard.js';
import {
  updateAdminAccountSchema,
  type UpdateAdminAccountBody,
} from './admin.schemas.js';
import {
  AdminService,
  toAdminAccountView,
  type AdminAccountView,
} from './admin.service.js';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminController {
  constructor(private readonly admins: AdminService) {}

  @Get('account')
  async account(
    @CurrentUser() user: AdminPrincipal,
  ): Promise<AdminAccountView> {
    return toAdminAccountView(await this.admins.getAccount(user.id));
  }

  @Patch('account')
  async update(
    @CurrentUser() user: AdminPrincipal,
    @Body({ schema: updateAdminAccountSchema })
    body: UpdateAdminAccountBody,
  ): Promise<AdminAccountView> {
    return toAdminAccountView(await this.admins.updateAccount(user.id, body));
  }
}
