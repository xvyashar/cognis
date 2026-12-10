import { createHash, randomBytes } from 'node:crypto';
import type { Device } from './device.entity.js';

export const deviceTokenPrefix = 'cgn_';
export const deviceTokenValidityLimits = { min: 1, max: 3650 };

const tokenBytes = 16;
const dayMs = 86_400_000;

export function generateDeviceToken(): string {
  return `${deviceTokenPrefix}${randomBytes(tokenBytes).toString('hex')}`;
}

export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function deviceTokenLast4(token: string): string {
  return token.slice(-4);
}

export function deviceTokenPreview(last4: string): string {
  return `${deviceTokenPrefix}••••••••${last4}`;
}

export function deviceTokenExpiresAt(
  device: Pick<Device, 'tokenIssuedAt' | 'tokenValidityDays'>,
): Date {
  return new Date(
    device.tokenIssuedAt.getTime() + device.tokenValidityDays * dayMs,
  );
}

export function isDeviceTokenExpired(
  device: Pick<Device, 'tokenIssuedAt' | 'tokenValidityDays'>,
): boolean {
  return deviceTokenExpiresAt(device).getTime() <= Date.now();
}
