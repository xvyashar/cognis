import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import {
  DEFAULT_PAGE_SIZE,
  encodeCursor,
  likePattern,
  pageOf,
  parseCursorDate,
  parseCursorId,
  readCursor,
  type Paginated,
} from '../database/pagination.js';
import { Device } from '../devices/device.entity.js';
import { Event } from '../events/event.entity.js';
import {
  ATTENDANCE_NOT_ATTACHED_TAG,
  type CheckInBody,
  type IdentifyBody,
  type ListAttendanceQuery,
  type UpdateAttendanceBody,
} from './attendance.schemas.js';
import { Attendance } from './attendance.entity.js';

export type AttendanceMember = {
  id: string;
  fullName: string;
  identifier: string;
};

export type EligibleEvent = {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  isRepeating: boolean;
  repeatDays: number[];
  alreadyCheckedIn: boolean;
};

export type IdentifyResult =
  | { matched: false; reason: 'no_match' }
  | {
      matched: true;
      member: AttendanceMember;
      score: number;
      events: EligibleEvent[];
    };

export type CheckInResult = {
  status: 'checked_in' | 'already_checked_in';
  member: AttendanceMember;
  event: { id: string; name: string } | null;
  checkedInAt: string;
  score: number;
};

export type AttendanceLogView = {
  id: string;
  eventId: string | null;
  eventName: string;
  deviceId: string | null;
  deviceName: string;
  memberId: string;
  memberName: string;
  memberIdentifier: string;
  memberEmail: string;
  checkedInAt: string;
  similarityScore: number;
  source: string;
};

type MatchRow = {
  embeddingId: string;
  memberId: string;
  fullName: string;
  identifier: string | null;
  score: number;
};

type InsertRow = {
  id: string;
  checkedInAt: Date;
};

type EventOccurrence = {
  start: Date;
  end: Date;
  dateKey: string;
};

type AttendanceFilters = {
  eventId?: string;
  tags?: string[];
  q?: string;
  from?: string;
  to?: string;
  attendanceId?: string;
  cursor?: string;
  limit?: number;
};

type AttendanceLogRow = {
  id: string;
  eventId: string | null;
  eventName: string | null;
  deviceId: string | null;
  deviceName: string | null;
  memberId: string;
  memberName: string;
  memberIdentifier: string | null;
  memberEmail: string | null;
  checkedInAt: Date;
  similarityScore: number;
  source: string;
};

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(Attendance)
    private readonly attendance: Repository<Attendance>,
    @InjectRepository(Event)
    private readonly events: Repository<Event>,
    @InjectRepository(Device)
    private readonly devices: Repository<Device>,
    private readonly config: ConfigService,
  ) {}

  async identify(input: IdentifyBody): Promise<IdentifyResult> {
    const match = await this.findMatch(input);
    if (!match) return { matched: false, reason: 'no_match' };

    return {
      matched: true,
      member: toMember(match),
      score: match.score,
      events: await this.eligibleEvents(match.memberId),
    };
  }

  async checkIn(input: CheckInBody, deviceId: string): Promise<CheckInResult> {
    const match = await this.findMatch(input);
    if (!match) {
      throw new UnprocessableEntityException(
        'The face did not match any active member.',
      );
    }

    if (!input.eventId) return this.checkInWithoutEvent(match, deviceId);

    const event = await this.events.findOne({
      where: { id: input.eventId },
      relations: { members: true },
    });
    if (!event) throw new NotFoundException('Event not found.');

    const now = new Date();
    const occurrence = currentOccurrence(event, now);
    if (!occurrence) {
      throw new BadRequestException('This event is not running right now.');
    }
    if (!isMemberAllowed(event, match.memberId)) {
      throw new ForbiddenException(
        'This member is not allowed to attend this event.',
      );
    }

    const inserted = (await this.attendance.query(
      `INSERT INTO "attendance" ("event_id", "member_id", "similarity_score", "matched_embedding_id", "source", "occurrence_date", "device_id")
       VALUES ($1, $2, $3, $4, 'face', $5, $6)
       ON CONFLICT ("event_id", "member_id", "occurrence_date") DO NOTHING
       RETURNING "id", "checked_in_at" AS "checkedInAt"`,
      [
        event.id,
        match.memberId,
        match.score,
        match.embeddingId,
        occurrence.dateKey,
        deviceId,
      ],
    )) as InsertRow[];

    let status: CheckInResult['status'];
    let checkedInAt: Date;

    if (inserted.length > 0) {
      status = 'checked_in';
      checkedInAt = inserted[0].checkedInAt;
    } else {
      const existing = await this.attendance.findOne({
        where: {
          eventId: event.id,
          memberId: match.memberId,
          occurrenceDate: occurrence.dateKey,
        },
      });
      if (!existing) {
        throw new InternalServerErrorException(
          'Could not record the attendance.',
        );
      }
      status = 'already_checked_in';
      checkedInAt = existing.checkedInAt;
    }

    return {
      status,
      member: toMember(match),
      event: { id: event.id, name: event.name },
      checkedInAt: new Date(checkedInAt).toISOString(),
      score: match.score,
    };
  }

  private async checkInWithoutEvent(
    match: MatchRow,
    deviceId: string,
  ): Promise<CheckInResult> {
    const inserted = (await this.attendance.query(
      `INSERT INTO "attendance" ("event_id", "member_id", "similarity_score", "matched_embedding_id", "source", "occurrence_date", "device_id")
       VALUES (NULL, $1, $2, $3, 'face', NULL, $4)
       RETURNING "id", "checked_in_at" AS "checkedInAt"`,
      [match.memberId, match.score, match.embeddingId, deviceId],
    )) as InsertRow[];

    const checkedInAt = inserted[0]?.checkedInAt;
    if (!checkedInAt) {
      throw new InternalServerErrorException(
        'Could not record the attendance.',
      );
    }

    return {
      status: 'checked_in',
      member: toMember(match),
      event: null,
      checkedInAt: new Date(checkedInAt).toISOString(),
      score: match.score,
    };
  }

  async listAttendance(
    query: ListAttendanceQuery = { limit: DEFAULT_PAGE_SIZE },
  ): Promise<Paginated<AttendanceLogView>> {
    return this.queryAttendance({
      tags: query.tags,
      q: query.q,
      from: query.from,
      to: query.to,
      cursor: query.cursor,
      limit: query.limit,
    });
  }

  async eventAttendance(
    eventId: string,
    query: ListAttendanceQuery = { limit: DEFAULT_PAGE_SIZE },
  ): Promise<Paginated<AttendanceLogView>> {
    const exists = await this.events.exists({ where: { id: eventId } });
    if (!exists) throw new NotFoundException('Event not found.');
    return this.queryAttendance({
      eventId,
      tags: query.tags,
      q: query.q,
      from: query.from,
      to: query.to,
      cursor: query.cursor,
      limit: query.limit,
    });
  }

  async updateAttendance(
    id: string,
    input: UpdateAttendanceBody,
  ): Promise<AttendanceLogView> {
    const existing = await this.attendance.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('Attendance log not found.');

    const nextEventId =
      input.eventId !== undefined ? input.eventId : existing.eventId;
    const nextDeviceId =
      input.deviceId !== undefined ? input.deviceId : existing.deviceId;
    const nextCheckedInAt =
      input.checkedInAt !== undefined
        ? new Date(input.checkedInAt)
        : existing.checkedInAt;

    if (nextDeviceId !== null) {
      const deviceExists = await this.devices.exists({
        where: { id: nextDeviceId },
      });
      if (!deviceExists) throw new NotFoundException('Device not found.');
    }

    let occurrenceDate: string | null = null;
    if (nextEventId !== null) {
      const event = await this.events.findOne({ where: { id: nextEventId } });
      if (!event) throw new NotFoundException('Event not found.');
      occurrenceDate = event.isRepeating
        ? dateKeyOf(nextCheckedInAt)
        : dateKeyOf(event.startsAt);
    }

    if (nextEventId !== null) {
      const sameOccurrence = await this.attendance
        .createQueryBuilder('a')
        .where('a.id <> :id', { id })
        .andWhere('a.memberId = :memberId', { memberId: existing.memberId })
        .andWhere('a.eventId = :eventId', { eventId: nextEventId })
        .andWhere('a.occurrenceDate = :occurrenceDate', { occurrenceDate })
        .getExists();

      if (sameOccurrence) {
        throw new ConflictException(
          'This member is already checked in for that event occurrence.',
        );
      }
    }

    await this.attendance.update(id, {
      eventId: nextEventId,
      deviceId: nextDeviceId,
      occurrenceDate,
      checkedInAt: nextCheckedInAt,
    });

    const page = await this.queryAttendance({ attendanceId: id, limit: 1 });
    const row = page.items[0];
    if (!row) throw new NotFoundException('Attendance log not found.');
    return row;
  }

  async removeAttendance(id: string): Promise<void> {
    const existing = await this.attendance.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('Attendance log not found.');
    await this.attendance.delete({ id });
  }

  private async queryAttendance(
    filters: AttendanceFilters = {},
  ): Promise<Paginated<AttendanceLogView>> {
    const params: unknown[] = [];
    const bind = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };
    const conditions: string[] = [];

    if (filters.eventId) {
      conditions.push(`a."event_id" = ${bind(filters.eventId)}::uuid`);
    }
    if (filters.attendanceId) {
      conditions.push(`a."id" = ${bind(filters.attendanceId)}::uuid`);
    }
    if (filters.tags && filters.tags.length > 0) {
      const eventIds = filters.tags.filter(
        (tag) => tag !== ATTENDANCE_NOT_ATTACHED_TAG,
      );
      const includeUnattached = filters.tags.includes(
        ATTENDANCE_NOT_ATTACHED_TAG,
      );
      const parts: string[] = [];
      if (eventIds.length > 0) {
        parts.push(
          `a."event_id" IN (${eventIds.map((id) => `${bind(id)}::uuid`).join(', ')})`,
        );
      }
      if (includeUnattached) parts.push('a."event_id" IS NULL');
      conditions.push(`(${parts.join(' OR ')})`);
    }
    if (filters.q) {
      const pattern = bind(likePattern(filters.q));
      conditions.push(
        `(m."full_name" ILIKE ${pattern} ESCAPE '\\' OR m."identifier" ILIKE ${pattern} ESCAPE '\\' OR m."email" ILIKE ${pattern} ESCAPE '\\')`,
      );
    }
    if (filters.from) {
      conditions.push(
        `a."checked_in_at" >= ${bind(filters.from)}::timestamptz`,
      );
    }
    if (filters.to) {
      conditions.push(`a."checked_in_at" <= ${bind(filters.to)}::timestamptz`);
    }

    const cursor = readCursor(filters.cursor, ['checkedInAt', 'id']);
    if (cursor) {
      const timeParam = bind(parseCursorDate(cursor.checkedInAt));
      const idParam = bind(parseCursorId(cursor.id));
      conditions.push(
        `(a."checked_in_at" < ${timeParam}::timestamptz OR (a."checked_in_at" = ${timeParam}::timestamptz AND a."id" < ${idParam}::uuid))`,
      );
    }

    const limit = filters.limit ?? DEFAULT_PAGE_SIZE;
    const limitParam = bind(limit + 1);
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await this.attendance.query(
      `SELECT a."id",
              a."event_id" AS "eventId",
              e."name" AS "eventName",
              a."device_id" AS "deviceId",
              d."name" AS "deviceName",
              a."member_id" AS "memberId",
              m."full_name" AS "memberName",
              m."identifier" AS "memberIdentifier",
              m."email" AS "memberEmail",
              a."checked_in_at" AS "checkedInAt",
              a."similarity_score" AS "similarityScore",
              a."source"
       FROM "attendance" a
       LEFT JOIN "events" e ON e."id" = a."event_id"
       LEFT JOIN "devices" d ON d."id" = a."device_id"
       JOIN "members" m ON m."id" = a."member_id"
       ${where}
       ORDER BY a."checked_in_at" DESC, a."id" DESC
       LIMIT ${limitParam}`,
      params,
    )) as AttendanceLogRow[];
    const views = rows.map((row) => ({
      id: row.id,
      eventId: row.eventId,
      eventName: row.eventName ?? 'Not Attached',
      deviceId: row.deviceId,
      deviceName: row.deviceName ?? '',
      memberId: row.memberId,
      memberName: row.memberName,
      memberIdentifier: row.memberIdentifier ?? '',
      memberEmail: row.memberEmail ?? '',
      checkedInAt: new Date(row.checkedInAt).toISOString(),
      similarityScore: row.similarityScore,
      source: row.source,
    }));

    return pageOf(views, limit, (view) =>
      encodeCursor({ checkedInAt: view.checkedInAt, id: view.id }),
    );
  }

  private async findMatch(input: {
    embedding: number[];
    model: string;
  }): Promise<MatchRow | null> {
    const vector = `[${input.embedding.join(',')}]`;
    const rows = (await this.attendance.query(
      `SELECT fe."id" AS "embeddingId",
              fe."member_id" AS "memberId",
              m."full_name" AS "fullName",
              m."identifier" AS "identifier",
              (1 - (fe."embedding" <=> $1::vector))::float8 AS "score"
       FROM "face_embeddings" fe
       JOIN "members" m ON m."id" = fe."member_id"
       WHERE m."is_active" = true AND fe."model" = $2
       ORDER BY fe."embedding" <=> $1::vector
       LIMIT 1`,
      [vector, input.model],
    )) as MatchRow[];

    const best = rows[0];
    if (!best) return null;

    const threshold = this.config.getOrThrow<number>('FACE_MATCH_THRESHOLD');
    if (best.score < threshold) return null;

    return best;
  }

  private async eligibleEvents(memberId: string): Promise<EligibleEvent[]> {
    const events = await this.events.find({
      relations: { members: true },
      order: { startsAt: 'ASC' },
    });
    const now = new Date();
    const eligible: { event: Event; dateKey: string }[] = [];

    for (const event of events) {
      const occurrence = currentOccurrence(event, now);
      if (occurrence && isMemberAllowed(event, memberId)) {
        eligible.push({ event, dateKey: occurrence.dateKey });
      }
    }

    if (eligible.length === 0) return [];

    const checked = await this.attendance.find({
      where: {
        memberId,
        eventId: In(eligible.map(({ event }) => event.id)),
      },
      select: { eventId: true, occurrenceDate: true },
    });
    const checkedKeys = new Set(
      checked.map((row) => `${row.eventId}:${row.occurrenceDate}`),
    );

    return eligible.map(({ event, dateKey }) => ({
      id: event.id,
      name: event.name,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      isRepeating: event.isRepeating,
      repeatDays: event.repeatDays ?? [],
      alreadyCheckedIn: checkedKeys.has(`${event.id}:${dateKey}`),
    }));
  }
}

function toMember(match: MatchRow): AttendanceMember {
  return {
    id: match.memberId,
    fullName: match.fullName,
    identifier: match.identifier ?? '',
  };
}

function dateKeyOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Occurrence running at `now`, using the server's local time zone. */
function currentOccurrence(event: Event, now: Date): EventOccurrence | null {
  const duration = event.endsAt.getTime() - event.startsAt.getTime();
  if (duration <= 0) return null;

  if (!event.isRepeating) {
    if (now < event.startsAt || now > event.endsAt) return null;
    return {
      start: event.startsAt,
      end: event.endsAt,
      dateKey: dateKeyOf(event.startsAt),
    };
  }

  const days = event.repeatDays ?? [];
  if (days.length === 0) return null;

  const lookback = Math.ceil(duration / 86_400_000);
  for (let offset = 0; offset <= lookback; offset += 1) {
    const day = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - offset,
    );
    const weekday = day.getDay() === 0 ? 7 : day.getDay();
    if (!days.includes(weekday)) continue;

    const start = new Date(day);
    start.setHours(
      event.startsAt.getHours(),
      event.startsAt.getMinutes(),
      event.startsAt.getSeconds(),
      event.startsAt.getMilliseconds(),
    );
    if (start < event.startsAt) continue;

    const end = new Date(start.getTime() + duration);
    if (now >= start && now <= end) {
      return { start, end, dateKey: dateKeyOf(start) };
    }
  }

  return null;
}

function isMemberAllowed(event: Event, memberId: string): boolean {
  return (
    event.isOpen ||
    (event.members ?? []).some((member) => member.id === memberId)
  );
}
