import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [AdminModule, DevicesModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
