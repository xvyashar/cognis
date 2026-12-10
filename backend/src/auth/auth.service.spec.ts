import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AdminUser } from '../admin/admin-user.entity.js';
import type { AdminService } from '../admin/admin.service.js';
import { hashPassword } from '../admin/password.js';
import type { AccessTokenService } from '../authorization/access-token.service.js';
import type { Device } from '../devices/device.entity.js';
import type { DevicesService } from '../devices/devices.service.js';
import { AuthService } from './auth.service.js';

function createFixture() {
  const findByUsername = vi.fn();
  const findByAccessToken = vi.fn();
  const signAdmin = vi.fn().mockResolvedValue('admin-jwt');
  const signDevice = vi.fn().mockResolvedValue('device-jwt');

  const service = new AuthService(
    { findByUsername, ensureInitialAdmin: vi.fn() } as unknown as AdminService,
    { findByAccessToken } as unknown as DevicesService,
    { signAdmin, signDevice } as unknown as AccessTokenService,
  );

  return { service, findByUsername, findByAccessToken, signAdmin, signDevice };
}

function adminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: 'admin-id',
    username: 'admin',
    passwordHash: '',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function deviceRecord(): Device {
  return {
    id: 'device-id',
    name: 'Front desk kiosk',
    description: '',
    tokenHash: 'hash',
    tokenLast4: '1234',
    tokenIssuedAt: new Date(),
    tokenValidityDays: 30,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('AuthService.loginAdmin', () => {
  it('issues an admin token for valid credentials', async () => {
    const fixture = createFixture();
    fixture.findByUsername.mockResolvedValue(
      adminUser({ passwordHash: await hashPassword('secret-password') }),
    );

    const session = await fixture.service.loginAdmin({
      username: 'admin',
      password: 'secret-password',
    });

    expect(session).toEqual({
      accessToken: 'admin-jwt',
      user: { role: 'admin', username: 'admin' },
    });
  });

  it('rejects a wrong password', async () => {
    const fixture = createFixture();
    fixture.findByUsername.mockResolvedValue(
      adminUser({ passwordHash: await hashPassword('secret-password') }),
    );

    await expect(
      fixture.service.loginAdmin({
        username: 'admin',
        password: 'wrong-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an unknown username with the same error', async () => {
    const fixture = createFixture();
    fixture.findByUsername.mockResolvedValue(null);

    await expect(
      fixture.service.loginAdmin({
        username: 'nobody',
        password: 'secret-password',
      }),
    ).rejects.toThrow('Invalid username or password.');
  });
});

describe('AuthService.loginDevice', () => {
  it('issues a device token for a registered device token', async () => {
    const fixture = createFixture();
    fixture.findByAccessToken.mockResolvedValue(deviceRecord());

    const session = await fixture.service.loginDevice({ token: 'cgn_valid' });

    expect(fixture.signDevice).toHaveBeenCalledOnce();
    expect(session).toEqual({
      accessToken: 'device-jwt',
      device: { id: 'device-id', name: 'Front desk kiosk' },
    });
  });

  it('rejects unknown and expired tokens', async () => {
    const fixture = createFixture();
    fixture.findByAccessToken.mockResolvedValue(null);

    await expect(
      fixture.service.loginDevice({ token: 'cgn_expired' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
