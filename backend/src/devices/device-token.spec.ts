import { describe, expect, it } from 'vitest';
import {
  deviceTokenExpiresAt,
  deviceTokenLast4,
  deviceTokenPreview,
  generateDeviceToken,
  hashDeviceToken,
  isDeviceTokenExpired,
} from './device-token.js';

describe('device tokens', () => {
  it('generates prefixed tokens that differ on every call', () => {
    const first = generateDeviceToken();
    const second = generateDeviceToken();

    expect(first.startsWith('cgn_')).toBe(true);
    expect(first).not.toBe(second);
    expect(first).toHaveLength('cgn_'.length + 32);
  });

  it('hashes tokens deterministically without keeping the plaintext', () => {
    const token = generateDeviceToken();
    const hash = hashDeviceToken(token);

    expect(hash).toBe(hashDeviceToken(token));
    expect(hash).not.toContain(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('exposes only the last four characters for display', () => {
    const token = generateDeviceToken();

    expect(deviceTokenLast4(token)).toBe(token.slice(-4));
    expect(deviceTokenPreview(deviceTokenLast4(token))).toBe(
      `cgn_••••••••${token.slice(-4)}`,
    );
  });

  it('computes expiry from the issue time and validity', () => {
    const issuedAt = new Date('2026-11-01T08:00:00.000Z');
    const device = { tokenIssuedAt: issuedAt, tokenValidityDays: 7 };

    expect(deviceTokenExpiresAt(device).toISOString()).toBe(
      '2026-11-08T08:00:00.000Z',
    );
  });

  it('treats a token past its validity as expired', () => {
    const expired = {
      tokenIssuedAt: new Date(Date.now() - 2 * 86_400_000),
      tokenValidityDays: 1,
    };
    const valid = {
      tokenIssuedAt: new Date(),
      tokenValidityDays: 30,
    };

    expect(isDeviceTokenExpired(expired)).toBe(true);
    expect(isDeviceTokenExpired(valid)).toBe(false);
  });
});
