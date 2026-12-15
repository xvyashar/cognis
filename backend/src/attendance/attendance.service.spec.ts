import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Device } from '../devices/device.entity.js';
import { Event } from '../events/event.entity.js';
import { Member } from '../members/member.entity.js';
import { Attendance } from './attendance.entity.js';
import { AttendanceService } from './attendance.service.js';

const embedding = Array.from({ length: 128 }, (_, index) => index / 128);
const model = 'sface-2021dec-int8';
const fixedNow = new Date(2099, 0, 5, 10, 0, 0);

function dateKeyOf(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function isoWeekdayOf(date: Date) {
  return date.getDay() === 0 ? 7 : date.getDay();
}

function makeAttendanceRepository() {
  const queryBuilder = {
    where: vi.fn(),
    andWhere: vi.fn(),
    getExists: vi.fn().mockResolvedValue(false),
  };
  queryBuilder.where.mockReturnValue(queryBuilder);
  queryBuilder.andWhere.mockReturnValue(queryBuilder);

  return {
    query: vi.fn().mockResolvedValue([]),
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn().mockResolvedValue(null),
    update: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
  };
}

function makeEventsRepository() {
  return {
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn().mockResolvedValue(null),
    exists: vi.fn().mockResolvedValue(false),
  };
}

function makeDevicesRepository() {
  return {
    exists: vi.fn().mockResolvedValue(true),
  };
}

function makeService(
  attendance = makeAttendanceRepository(),
  events = makeEventsRepository(),
  devices = makeDevicesRepository(),
  threshold = 0.363,
) {
  return new AttendanceService(
    attendance as unknown as Repository<Attendance>,
    events as unknown as Repository<Event>,
    devices as unknown as Repository<Device>,
    {
      getOrThrow: vi.fn().mockReturnValue(threshold),
    } as unknown as ConfigService,
  );
}

function makeMatch(overrides: Record<string, unknown> = {}) {
  return {
    embeddingId: 'embedding-1',
    memberId: 'member-1',
    fullName: 'Amara Okafor',
    identifier: 'EMP-001',
    score: 0.9,
    ...overrides,
  };
}

function makeEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: 'event-1',
    name: 'Annual General Meeting',
    description: null,
    startsAt: new Date(2099, 0, 5, 9, 0, 0),
    endsAt: new Date(2099, 0, 5, 11, 0, 0),
    isOpen: true,
    isRepeating: false,
    repeatDays: [],
    members: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeMember(id = 'member-1'): Member {
  return {
    id,
    fullName: 'Amara Okafor',
    identifier: 'EMP-001',
    email: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('AttendanceService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns a generic no-match result when no face matches', async () => {
    const attendance = makeAttendanceRepository();
    const service = makeService(attendance);

    await expect(service.identify({ embedding, model })).resolves.toEqual({
      matched: false,
      reason: 'no_match',
    });
  });

  it('rejects a match below the configured threshold', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch({ score: 0.2 })]);
    const service = makeService(
      attendance,
      makeEventsRepository(),
      makeDevicesRepository(),
      0.363,
    );

    await expect(service.identify({ embedding, model })).resolves.toEqual({
      matched: false,
      reason: 'no_match',
    });
  });

  it('lists only events open to the matched member and marks existing check-ins', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch()]);
    attendance.find.mockResolvedValue([
      { eventId: 'event-private', occurrenceDate: dateKeyOf(fixedNow) },
    ]);
    const events = makeEventsRepository();
    events.find.mockResolvedValue([
      makeEvent(),
      makeEvent({
        id: 'event-private',
        name: 'Security Briefing',
        isOpen: false,
        members: [makeMember()],
      }),
      makeEvent({
        id: 'event-other',
        name: 'Other team',
        isOpen: false,
        members: [makeMember('member-2')],
      }),
      makeEvent({
        id: 'event-ended',
        name: 'Old event',
        startsAt: new Date('2000-01-01T09:00:00Z'),
        endsAt: new Date('2000-01-01T11:00:00Z'),
      }),
    ]);
    const service = makeService(attendance, events);

    const result = await service.identify({ embedding, model });

    expect(result.matched).toBe(true);
    if (!result.matched) return;
    expect(result.member).toEqual({
      id: 'member-1',
      fullName: 'Amara Okafor',
      identifier: 'EMP-001',
    });
    expect(result.events.map((event) => event.id)).toEqual([
      'event-1',
      'event-private',
    ]);
    expect(result.events[0]?.alreadyCheckedIn).toBe(false);
    expect(result.events[1]?.alreadyCheckedIn).toBe(true);
  });

  it('records a check-in idempotently and reports the inserted time', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query
      .mockResolvedValueOnce([makeMatch()])
      .mockResolvedValueOnce([
        { id: 'attendance-1', checkedInAt: new Date('2099-01-01T09:05:00Z') },
      ]);
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(
      makeEvent({ isOpen: false, members: [makeMember()] }),
    );
    const service = makeService(attendance, events);

    const result = await service.checkIn(
      {
        embedding,
        model,
        eventId: 'event-1',
      },
      'device-1',
    );

    expect(result.status).toBe('checked_in');
    expect(result.checkedInAt).toBe('2099-01-01T09:05:00.000Z');
    expect(result.member.id).toBe('member-1');
    expect(result.event).toEqual({
      id: 'event-1',
      name: 'Annual General Meeting',
    });

    const [sql, params] = attendance.query.mock.calls[1] ?? [];
    expect(String(sql)).toContain('ON CONFLICT');
    expect(params).toEqual([
      'event-1',
      'member-1',
      0.9,
      'embedding-1',
      dateKeyOf(fixedNow),
      'device-1',
    ]);
  });

  it('returns already-checked-in with the existing time on a repeat scan', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query
      .mockResolvedValueOnce([makeMatch()])
      .mockResolvedValueOnce([]);
    attendance.findOne.mockResolvedValue({
      checkedInAt: new Date('2099-01-01T09:05:00Z'),
    });
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(makeEvent());
    const service = makeService(attendance, events);

    const result = await service.checkIn(
      {
        embedding,
        model,
        eventId: 'event-1',
      },
      'device-1',
    );

    expect(result.status).toBe('already_checked_in');
    expect(result.checkedInAt).toBe('2099-01-01T09:05:00.000Z');
  });

  it('rejects a confirm when the face no longer matches', async () => {
    const service = makeService();

    await expect(
      service.checkIn({ embedding, model, eventId: 'event-1' }, 'device-1'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('records an unattached check-in when no event is sent', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query
      .mockResolvedValueOnce([makeMatch()])
      .mockResolvedValueOnce([
        { id: 'attendance-1', checkedInAt: new Date('2099-01-01T09:05:00Z') },
      ]);
    const events = makeEventsRepository();
    const service = makeService(attendance, events);

    const result = await service.checkIn({ embedding, model }, 'device-1');

    expect(result.status).toBe('checked_in');
    expect(result.event).toBeNull();
    expect(result.checkedInAt).toBe('2099-01-01T09:05:00.000Z');
    expect(events.findOne).not.toHaveBeenCalled();

    const [sql, params] = attendance.query.mock.calls[1] ?? [];
    expect(String(sql)).toContain('VALUES (NULL');
    expect(params).toEqual(['member-1', 0.9, 'embedding-1', 'device-1']);
  });

  it('rejects a confirm for a missing event', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch()]);
    const service = makeService(attendance);

    await expect(
      service.checkIn({ embedding, model, eventId: 'missing' }, 'device-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects a confirm for an ended event', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch()]);
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(
      makeEvent({
        startsAt: new Date('2000-01-01T09:00:00Z'),
        endsAt: new Date('2000-01-01T11:00:00Z'),
      }),
    );
    const service = makeService(attendance, events);

    await expect(
      service.checkIn({ embedding, model, eventId: 'event-1' }, 'device-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a confirm when the member is not allowed on a private event', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch()]);
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(
      makeEvent({ isOpen: false, members: [makeMember('member-2')] }),
    );
    const service = makeService(attendance, events);

    await expect(
      service.checkIn({ embedding, model, eventId: 'event-1' }, 'device-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lists a repeating event only on its repeat day and inside the occurrence window', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch()]);
    const events = makeEventsRepository();
    const weekday = isoWeekdayOf(fixedNow);
    const otherDay = (weekday % 7) + 1;
    events.find.mockResolvedValue([
      makeEvent({
        id: 'event-repeat',
        isRepeating: true,
        repeatDays: [weekday],
        startsAt: new Date(2099, 0, 1, 9, 0, 0),
        endsAt: new Date(2099, 0, 1, 11, 0, 0),
      }),
      makeEvent({
        id: 'event-other-day',
        isRepeating: true,
        repeatDays: [otherDay],
        startsAt: new Date(2099, 0, 1, 9, 0, 0),
        endsAt: new Date(2099, 0, 1, 11, 0, 0),
      }),
      makeEvent({
        id: 'event-repeat-outside',
        isRepeating: true,
        repeatDays: [weekday],
        startsAt: new Date(2099, 0, 1, 12, 0, 0),
        endsAt: new Date(2099, 0, 1, 13, 0, 0),
      }),
    ]);
    attendance.find.mockResolvedValue([
      { eventId: 'event-repeat', occurrenceDate: '2099-01-01' },
    ]);
    const service = makeService(attendance, events);

    const result = await service.identify({ embedding, model });

    expect(result.matched).toBe(true);
    if (!result.matched) return;
    expect(result.events.map((event) => event.id)).toEqual(['event-repeat']);
    expect(result.events[0]?.alreadyCheckedIn).toBe(false);
  });

  it('marks a repeating event as checked in for the current occurrence only', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch()]);
    const events = makeEventsRepository();
    events.find.mockResolvedValue([
      makeEvent({
        id: 'event-repeat',
        isRepeating: true,
        repeatDays: [isoWeekdayOf(fixedNow)],
        startsAt: new Date(2099, 0, 1, 9, 0, 0),
        endsAt: new Date(2099, 0, 1, 11, 0, 0),
      }),
    ]);
    attendance.find.mockResolvedValue([
      { eventId: 'event-repeat', occurrenceDate: dateKeyOf(fixedNow) },
    ]);
    const service = makeService(attendance, events);

    const result = await service.identify({ embedding, model });

    expect(result.matched).toBe(true);
    if (!result.matched) return;
    expect(result.events[0]?.alreadyCheckedIn).toBe(true);
  });

  it('rejects a confirm outside the repeating event occurrence window', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([makeMatch()]);
    const events = makeEventsRepository();
    const otherDay = (isoWeekdayOf(fixedNow) % 7) + 1;
    events.findOne.mockResolvedValue(
      makeEvent({
        isRepeating: true,
        repeatDays: [otherDay],
        startsAt: new Date(2099, 0, 1, 9, 0, 0),
        endsAt: new Date(2099, 0, 1, 11, 0, 0),
      }),
    );
    const service = makeService(attendance, events);

    await expect(
      service.checkIn({ embedding, model, eventId: 'event-1' }, 'device-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lists attendance logs with empty strings for missing member fields', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([
      {
        id: 'attendance-1',
        eventId: 'event-1',
        eventName: 'Annual General Meeting',
        deviceId: 'device-1',
        deviceName: 'Front Desk',
        memberId: 'member-1',
        memberName: 'Amara Okafor',
        memberIdentifier: null,
        memberEmail: null,
        checkedInAt: new Date('2099-01-01T09:05:00Z'),
        similarityScore: 0.9,
        source: 'face',
      },
    ]);
    const service = makeService(attendance);

    const page = await service.listAttendance();

    expect(page.items).toEqual([
      {
        id: 'attendance-1',
        eventId: 'event-1',
        eventName: 'Annual General Meeting',
        deviceId: 'device-1',
        deviceName: 'Front Desk',
        memberId: 'member-1',
        memberName: 'Amara Okafor',
        memberIdentifier: '',
        memberEmail: '',
        checkedInAt: '2099-01-01T09:05:00.000Z',
        similarityScore: 0.9,
        source: 'face',
      },
    ]);
  });

  it('lists a log without an event as Not Attached', async () => {
    const attendance = makeAttendanceRepository();
    attendance.query.mockResolvedValue([
      {
        id: 'attendance-2',
        eventId: null,
        eventName: null,
        deviceId: null,
        deviceName: null,
        memberId: 'member-1',
        memberName: 'Amara Okafor',
        memberIdentifier: 'EMP-001',
        memberEmail: 'amara@example.com',
        checkedInAt: new Date('2099-01-01T09:05:00Z'),
        similarityScore: 0.9,
        source: 'manual',
      },
    ]);
    const service = makeService(attendance);

    const page = await service.listAttendance();

    expect(page.items[0]?.eventId).toBeNull();
    expect(page.items[0]?.eventName).toBe('Not Attached');
    expect(page.items[0]?.deviceId).toBeNull();
    expect(page.items[0]?.deviceName).toBe('');
  });

  it('returns attendance logs as a cursor page with filters', async () => {
    const attendance = makeAttendanceRepository();
    const row = (id: string, checkedInAt: string) => ({
      id,
      eventId: null,
      eventName: null,
      deviceId: null,
      deviceName: null,
      memberId: 'member-1',
      memberName: 'Amara Okafor',
      memberIdentifier: 'EMP-001',
      memberEmail: 'amara@example.com',
      checkedInAt: new Date(checkedInAt),
      similarityScore: 0.9,
      source: 'face',
    });
    attendance.query.mockResolvedValue([
      row('attendance-1', '2099-01-02T10:00:00Z'),
      row('attendance-2', '2099-01-01T10:00:00Z'),
    ]);
    const service = makeService(attendance);

    const page = await service.listAttendance({
      limit: 1,
      q: 'amara',
      from: '2099-01-01T00:00:00.000Z',
      to: '2099-01-02T23:59:59.999Z',
    });

    expect(page.items.map((log) => log.id)).toEqual(['attendance-1']);
    expect(page.nextCursor).toEqual(expect.any(String));

    const [sql, params] = attendance.query.mock.calls[0] ?? [];
    expect(String(sql)).toContain('ILIKE');
    expect(String(sql)).toContain('LIMIT');
    expect(params).toEqual([
      '%amara%',
      '2099-01-01T00:00:00.000Z',
      '2099-01-02T23:59:59.999Z',
      2,
    ]);
  });

  it('filters attendance logs by event tags and unattached', async () => {
    const attendance = makeAttendanceRepository();
    const service = makeService(attendance);

    await service.listAttendance({
      limit: 10,
      tags: ['not-attached', '11111111-1111-4111-8111-111111111111'],
    });

    const [sql, params] = attendance.query.mock.calls[0] ?? [];
    expect(String(sql)).toContain('a."event_id" IS NULL');
    expect(params).toEqual(['11111111-1111-4111-8111-111111111111', 11]);
  });

  it('reports a missing event for the event report', async () => {
    const service = makeService();

    await expect(service.eventAttendance('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects editing a missing attendance log', async () => {
    const service = makeService();

    await expect(
      service.updateAttendance('missing', { eventId: 'event-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('updates the event and checked-in time of a log', async () => {
    const attendance = makeAttendanceRepository();
    attendance.findOne.mockResolvedValue({
      id: 'attendance-1',
      eventId: null,
      deviceId: 'device-1',
      memberId: 'member-1',
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
    attendance.query.mockResolvedValue([
      {
        id: 'attendance-1',
        eventId: 'event-1',
        eventName: 'Annual General Meeting',
        deviceId: 'device-1',
        deviceName: 'Front Desk',
        memberId: 'member-1',
        memberName: 'Amara Okafor',
        memberIdentifier: 'EMP-001',
        memberEmail: 'amara@example.com',
        checkedInAt: new Date('2099-01-05T10:30:00Z'),
        similarityScore: 0.9,
        source: 'face',
      },
    ]);
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(makeEvent());
    const service = makeService(attendance, events);

    const result = await service.updateAttendance('attendance-1', {
      eventId: 'event-1',
      checkedInAt: '2099-01-05T10:30:00.000Z',
    });

    expect(result.eventId).toBe('event-1');
    expect(result.checkedInAt).toBe('2099-01-05T10:30:00.000Z');
    expect(attendance.update).toHaveBeenCalledWith('attendance-1', {
      eventId: 'event-1',
      deviceId: 'device-1',
      occurrenceDate: dateKeyOf(new Date(2099, 0, 5, 9, 0, 0)),
      checkedInAt: new Date('2099-01-05T10:30:00.000Z'),
    });
  });

  it('detaches a log from its event when eventId is null', async () => {
    const attendance = makeAttendanceRepository();
    attendance.findOne.mockResolvedValue({
      id: 'attendance-1',
      eventId: 'event-1',
      deviceId: 'device-1',
      memberId: 'member-1',
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
    attendance.query.mockResolvedValue([
      {
        id: 'attendance-1',
        eventId: null,
        eventName: null,
        deviceId: 'device-1',
        deviceName: 'Front Desk',
        memberId: 'member-1',
        memberName: 'Amara Okafor',
        memberIdentifier: 'EMP-001',
        memberEmail: 'amara@example.com',
        checkedInAt: new Date('2099-01-05T09:05:00Z'),
        similarityScore: 0.9,
        source: 'face',
      },
    ]);
    const service = makeService(attendance);

    const result = await service.updateAttendance('attendance-1', {
      eventId: null,
    });

    expect(result.eventId).toBeNull();
    expect(result.eventName).toBe('Not Attached');
    expect(attendance.createQueryBuilder).not.toHaveBeenCalled();
    expect(attendance.update).toHaveBeenCalledWith('attendance-1', {
      eventId: null,
      deviceId: 'device-1',
      occurrenceDate: null,
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
  });

  it('rejects editing to a missing event', async () => {
    const attendance = makeAttendanceRepository();
    attendance.findOne.mockResolvedValue({
      id: 'attendance-1',
      eventId: null,
      deviceId: null,
      memberId: 'member-1',
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
    const service = makeService(attendance);

    await expect(
      service.updateAttendance('attendance-1', { eventId: 'missing' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects editing to an event occurrence the member already has', async () => {
    const attendance = makeAttendanceRepository();
    attendance.findOne.mockResolvedValue({
      id: 'attendance-1',
      eventId: null,
      deviceId: null,
      memberId: 'member-1',
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(makeEvent());
    const queryBuilder = {
      where: vi.fn(),
      andWhere: vi.fn(),
      getExists: vi.fn().mockResolvedValue(true),
    };
    queryBuilder.where.mockReturnValue(queryBuilder);
    queryBuilder.andWhere.mockReturnValue(queryBuilder);
    attendance.createQueryBuilder.mockReturnValue(queryBuilder);
    const service = makeService(attendance, events);

    await expect(
      service.updateAttendance('attendance-1', { eventId: 'event-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(attendance.update).not.toHaveBeenCalled();
  });

  it('updates the device of a log and detaches it when deviceId is null', async () => {
    const attendance = makeAttendanceRepository();
    attendance.findOne.mockResolvedValue({
      id: 'attendance-1',
      eventId: 'event-1',
      deviceId: 'device-1',
      memberId: 'member-1',
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
    attendance.query.mockResolvedValue([
      {
        id: 'attendance-1',
        eventId: 'event-1',
        eventName: 'Annual General Meeting',
        deviceId: 'device-2',
        deviceName: 'Back desk',
        memberId: 'member-1',
        memberName: 'Amara Okafor',
        memberIdentifier: 'EMP-001',
        memberEmail: 'amara@example.com',
        checkedInAt: new Date('2099-01-05T09:05:00Z'),
        similarityScore: 0.9,
        source: 'face',
      },
    ]);
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(makeEvent());
    const devices = makeDevicesRepository();
    const service = makeService(attendance, events, devices);

    await service.updateAttendance('attendance-1', { deviceId: 'device-2' });

    expect(devices.exists).toHaveBeenCalledWith({
      where: { id: 'device-2' },
    });
    expect(attendance.update).toHaveBeenCalledWith('attendance-1', {
      eventId: 'event-1',
      deviceId: 'device-2',
      occurrenceDate: dateKeyOf(new Date(2099, 0, 5, 9, 0, 0)),
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });

    attendance.findOne.mockResolvedValue({
      id: 'attendance-1',
      eventId: 'event-1',
      deviceId: 'device-2',
      memberId: 'member-1',
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
    await service.updateAttendance('attendance-1', { deviceId: null });
    expect(attendance.update).toHaveBeenLastCalledWith('attendance-1', {
      eventId: 'event-1',
      deviceId: null,
      occurrenceDate: dateKeyOf(new Date(2099, 0, 5, 9, 0, 0)),
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
  });

  it('rejects editing to a missing device', async () => {
    const attendance = makeAttendanceRepository();
    attendance.findOne.mockResolvedValue({
      id: 'attendance-1',
      eventId: null,
      deviceId: null,
      memberId: 'member-1',
      checkedInAt: new Date('2099-01-05T09:05:00Z'),
    });
    const devices = makeDevicesRepository();
    devices.exists.mockResolvedValue(false);
    const service = makeService(attendance, makeEventsRepository(), devices);

    await expect(
      service.updateAttendance('attendance-1', { deviceId: 'missing' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(attendance.update).not.toHaveBeenCalled();
  });

  it('deletes an attendance log', async () => {
    const attendance = makeAttendanceRepository();
    attendance.findOne.mockResolvedValue({ id: 'attendance-1' });
    const service = makeService(attendance);

    await service.removeAttendance('attendance-1');

    expect(attendance.delete).toHaveBeenCalledWith({ id: 'attendance-1' });
  });

  it('rejects deleting a missing attendance log', async () => {
    const service = makeService();

    await expect(service.removeAttendance('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
