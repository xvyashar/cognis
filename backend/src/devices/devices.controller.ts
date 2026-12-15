import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { Paginated } from '../database/pagination.js';
import { Roles } from '../authorization/roles.decorator.js';
import { JwtAuthGuard } from '../authorization/jwt-auth.guard.js';
import { RolesGuard } from '../authorization/roles.guard.js';
import {
  createDeviceSchema,
  deviceIdSchema,
  listDevicesQuerySchema,
  updateDeviceSchema,
  type CreateDeviceBody,
  type ListDevicesQuery,
  type UpdateDeviceBody,
} from './device.schemas.js';
import {
  DevicesService,
  type DeviceView,
  type IssuedDeviceToken,
} from './devices.service.js';

@Controller('devices')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  list(
    @Query({ schema: listDevicesQuerySchema }) query: ListDevicesQuery,
  ): Promise<Paginated<DeviceView>> {
    return this.devices.list(query);
  }

  @Post()
  create(
    @Body({ schema: createDeviceSchema }) body: CreateDeviceBody,
  ): Promise<IssuedDeviceToken> {
    return this.devices.create(body);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: deviceIdSchema }) id: string,
    @Body({ schema: updateDeviceSchema }) body: UpdateDeviceBody,
  ): Promise<DeviceView> {
    return this.devices.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', { schema: deviceIdSchema }) id: string,
  ): Promise<void> {
    await this.devices.remove(id);
  }

  @Post(':id/token')
  rotate(
    @Param('id', { schema: deviceIdSchema }) id: string,
  ): Promise<IssuedDeviceToken> {
    return this.devices.rotateToken(id);
  }
}
