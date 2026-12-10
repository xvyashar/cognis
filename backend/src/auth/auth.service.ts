import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AdminService } from '../admin/admin.service.js';
import { hashPassword, verifyPassword } from '../admin/password.js';
import { AccessTokenService } from '../authorization/access-token.service.js';
import { DevicesService } from '../devices/devices.service.js';
import type { AdminLoginBody, DeviceLoginBody } from './auth.schemas.js';

const fallbackHash = hashPassword('cognis-invalid-credentials');

export type AdminSession = {
  accessToken: string;
  user: { role: 'admin'; username: string };
};

export type DeviceSession = {
  accessToken: string;
  device: { id: string; name: string };
};

@Injectable()
export class AuthService {
  constructor(
    private readonly admins: AdminService,
    private readonly devices: DevicesService,
    private readonly tokens: AccessTokenService,
  ) {}

  async loginAdmin({
    username,
    password,
  }: AdminLoginBody): Promise<AdminSession> {
    const admin = await this.admins.findByUsername(username);
    const valid = await verifyPassword(
      password,
      admin?.passwordHash ?? (await fallbackHash),
    );

    if (!admin || !valid) {
      throw new UnauthorizedException('Invalid username or password.');
    }

    return {
      accessToken: await this.tokens.signAdmin(admin),
      user: { role: 'admin', username: admin.username },
    };
  }

  async loginDevice({ token }: DeviceLoginBody): Promise<DeviceSession> {
    const device = await this.devices.findByAccessToken(token);

    if (!device) {
      throw new UnauthorizedException('Invalid or expired device token.');
    }

    return {
      accessToken: await this.tokens.signDevice(device),
      device: { id: device.id, name: device.name },
    };
  }
}
