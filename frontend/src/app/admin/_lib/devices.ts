import { formatDatePart, formatDateTime, pad } from "./datetime";

export type Device = {
  id: string;
  name: string;
  description: string;
  tokenValidityDays: number;
  tokenLast4: string;
  tokenPreview: string;
  tokenIssuedAt: string;
  tokenExpiresAt: string;
  createdAt: string;
};

export type IssuedDeviceToken = {
  device: Device;
  accessToken: string;
};

export const validityLimits = { min: 1, max: 3650 };

export function formatValidity(days: number) {
  return days === 1 ? "1 day" : `${days} days`;
}

/**
 * Minute resolution keeps the value stable between renders; a millisecond
 * snapshot would change on every read and loop React's external store.
 */
export function nowMs() {
  return Math.floor(Date.now() / 60_000) * 60_000;
}

/** Formats an ISO timestamp in the admin's local time, matching `formatDateTime`. */
export function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return formatDateTime(
    `${formatDatePart(
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
    )}T${pad(date.getHours())}:${pad(date.getMinutes())}`,
  );
}

/** `now` is null until the client has mounted, since prerendering may not read the clock. */
export function isTokenExpired(
  device: Pick<Device, "tokenExpiresAt">,
  now: number | null,
) {
  if (now === null) return false;

  const expiresAt = Date.parse(device.tokenExpiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= now;
}
