import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;

export const pageQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, 'Limit must be at least 1.')
    .max(MAX_PAGE_SIZE, `Limit must be at most ${MAX_PAGE_SIZE}.`)
    .default(DEFAULT_PAGE_SIZE),
  cursor: z.string().trim().min(1).max(1000).optional(),
});

export type PageQuery = z.infer<typeof pageQuerySchema>;

export type Paginated<T> = {
  items: T[];
  nextCursor: string | null;
};

export function pageOf<T>(
  rows: T[],
  limit: number,
  cursorOf: (row: T) => string,
): Paginated<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];

  return {
    items,
    nextCursor: hasMore && last !== undefined ? cursorOf(last) : null,
  };
}

export function encodeCursor(payload: Record<string, string>): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function readCursor(
  cursor: string | undefined,
  keys: readonly string[],
): Record<string, string> | null {
  if (!cursor) return null;

  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      keys.every((key) => {
        const field = (value as Record<string, unknown>)[key];
        return (
          typeof field === 'string' && field.length > 0 && field.length <= 200
        );
      })
    ) {
      return value as Record<string, string>;
    }
  } catch {
    // Fall through to the error.
  }

  throw new BadRequestException('Invalid pagination cursor.');
}

export function parseCursorDate(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('Invalid pagination cursor.');
  }
  return date;
}

export function parseCursorId(value: string): string {
  if (!z.uuid().safeParse(value).success) {
    throw new BadRequestException('Invalid pagination cursor.');
  }
  return value;
}

export function likePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
