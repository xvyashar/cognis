import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../authorization/current-user.decorator.js';
import { JwtAuthGuard } from '../authorization/jwt-auth.guard.js';
import type { AuthenticatedPrincipal } from '../authorization/principal.js';
import {
  adminLoginSchema,
  deviceLoginSchema,
  type AdminLoginBody,
  type DeviceLoginBody,
} from './auth.schemas.js';
import {
  AuthService,
  type AdminSession,
  type DeviceSession,
} from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('admin/login')
  @HttpCode(200)
  loginAdmin(
    @Body({ schema: adminLoginSchema }) body: AdminLoginBody,
  ): Promise<AdminSession> {
    return this.auth.loginAdmin(body);
  }

  @Post('device/login')
  @HttpCode(200)
  loginDevice(
    @Body({ schema: deviceLoginSchema }) body: DeviceLoginBody,
  ): Promise<DeviceSession> {
    return this.auth.loginDevice(body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthenticatedPrincipal): AuthenticatedPrincipal {
    return user;
  }
}
