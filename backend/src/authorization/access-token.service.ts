import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AdminUser } from '../admin/admin-user.entity.js';
import type { Device } from '../devices/device.entity.js';
import type { AuthenticatedPrincipal, UserRole } from './principal.js';

type AccessTokenPayload = {
  sub: string;
  role: UserRole;
  username?: string;
  deviceName?: string;
  tokenIssuedAt?: number;
};

@Injectable()
export class AccessTokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  signAdmin(admin: AdminUser): Promise<string> {
    return this.jwt.signAsync(
      { sub: admin.id, role: 'admin', username: admin.username },
      { expiresIn: this.config.getOrThrow<number>('JWT_TTL_SECONDS') },
    );
  }

  signDevice(device: Device): Promise<string> {
    return this.jwt.signAsync(
      {
        sub: device.id,
        role: 'device',
        deviceName: device.name,
        tokenIssuedAt: device.tokenIssuedAt.getTime(),
      },
      { expiresIn: this.config.getOrThrow<number>('DEVICE_JWT_TTL_SECONDS') },
    );
  }

  async verify(token: string): Promise<AuthenticatedPrincipal | null> {
    let payload: AccessTokenPayload;

    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      return null;
    }

    if (typeof payload.sub !== 'string' || !payload.sub) return null;

    if (payload.role === 'admin') {
      return {
        role: 'admin',
        id: payload.sub,
        username: payload.username ?? '',
      };
    }

    if (payload.role === 'device') {
      return {
        role: 'device',
        id: payload.sub,
        name: payload.deviceName ?? '',
      };
    }

    return null;
  }
}
