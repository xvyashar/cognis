import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { Member } from '../members/member.entity.js';
import { Event } from './event.entity.js';
import { EventsService } from './events.service.js';

function makeEventsRepository() {
  const queryBuilder = {
    orderBy: vi.fn(),
    addOrderBy: vi.fn(),
    take: vi.fn(),
    andWhere: vi.fn(),
    getMany: vi.fn().mockResolvedValue([]),
  };
  queryBuilder.orderBy.mockReturnValue(queryBuilder);
  queryBuilder.addOrderBy.mockReturnValue(queryBuilder);
  queryBuilder.take.mockReturnValue(queryBuilder);
  queryBuilder.andWhere.mockReturnValue(queryBuilder);

  return {
    queryBuilder,
    find: vi.fn().mockResolvedValue([]),
    createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    findOne: vi.fn().mockResolvedValue(null),
    create: vi.fn((input: Partial<Event>) => input),
    save: vi.fn(async (input: Partial<Event>) => ({
      ...input,
      id: input.id ?? 'event-1',
      createdAt: input.createdAt ?? new Date(),
      updatedAt: input.updatedAt ?? new Date(),
    })),
    remove: vi.fn().mockResolvedValue(undefined),
  };
}

function makeMembersRepository() {
  return {
    findBy: vi.fn().mockResolvedValue([]),
  };
}

function makeService(
  events: ReturnType<typeof makeEventsRepository>,
  members = makeMembersRepository(),
) {
  return new EventsService(
    events as unknown as Repository<Event>,
    members as unknown as Repository<Member>,
  );
}

function makeEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: 'event-id',
    name: 'Annual General Meeting',
    description: 'Review of the year.',
    startsAt: new Date('2026-11-24T09:00:00Z'),
    endsAt: new Date('2026-11-24T11:00:00Z'),
    isOpen: true,
    isRepeating: false,
    repeatDays: [],
    members: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('EventsService', () => {
  it('creates an event and returns ISO timestamps', async () => {
    const events = makeEventsRepository();
    const service = makeService(events);

    const created = await service.create({
      name: 'Annual General Meeting',
      description: null,
      startsAt: '2026-11-24T09:00:00.000Z',
      endsAt: '2026-11-24T11:00:00.000Z',
      isOpen: true,
      isRepeating: false,
      repeatDays: [],
      memberIds: [],
    });

    expect(events.create).toHaveBeenCalledOnce();
    expect(created.description).toBe('');
    expect(created.startsAt).toBe('2026-11-24T09:00:00.000Z');
    expect(created.memberIds).toEqual([]);
  });

  it('rejects member ids that do not exist', async () => {
    const events = makeEventsRepository();
    const members = makeMembersRepository();
    members.findBy.mockResolvedValue([{ id: 'member-1' }]);
    const service = makeService(events, members);

    await expect(
      service.create({
        name: 'Restricted',
        startsAt: '2026-11-24T09:00:00.000Z',
        endsAt: '2026-11-24T11:00:00.000Z',
        isOpen: false,
        isRepeating: false,
        repeatDays: [],
        memberIds: ['member-1', 'member-2'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates only the provided fields', async () => {
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(makeEvent());
    const service = makeService(events);

    const updated = await service.update('event-id', { isOpen: false });

    const saved = events.save.mock.calls[0]?.[0];
    expect(saved?.isOpen).toBe(false);
    expect(saved?.name).toBe('Annual General Meeting');
    expect(updated.isOpen).toBe(false);
  });

  it('replaces the member list when member ids are provided', async () => {
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(makeEvent());
    const members = makeMembersRepository();
    members.findBy.mockResolvedValue([{ id: 'member-1' }, { id: 'member-2' }]);
    const service = makeService(events, members);

    const updated = await service.update('event-id', {
      memberIds: ['member-1', 'member-2'],
    });

    expect(updated.memberIds).toEqual(['member-1', 'member-2']);
  });

  it('deletes the event row', async () => {
    const events = makeEventsRepository();
    events.findOne.mockResolvedValue(makeEvent());
    const service = makeService(events);

    await service.remove('event-id');

    expect(events.remove).toHaveBeenCalledOnce();
  });

  it('reports a missing event as not found', async () => {
    const service = makeService(makeEventsRepository());

    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists events in pages ordered by start time', async () => {
    const events = makeEventsRepository();
    const first = makeEvent({
      id: 'event-1',
      startsAt: new Date('2026-11-24T09:00:00Z'),
      endsAt: new Date('2026-11-24T11:00:00Z'),
    });
    const second = makeEvent({
      id: 'event-2',
      startsAt: new Date('2026-11-25T09:00:00Z'),
      endsAt: new Date('2026-11-25T11:00:00Z'),
    });
    events.queryBuilder.getMany.mockResolvedValue([first, second]);
    events.find.mockResolvedValue([second, first]);
    const service = makeService(events);

    const page = await service.list({ limit: 1 });

    expect(page.items.map((event) => event.id)).toEqual(['event-1']);
    expect(page.nextCursor).toEqual(expect.any(String));
    expect(events.queryBuilder.orderBy).toHaveBeenCalledWith(
      'e.startsAt',
      'ASC',
    );
    expect(events.queryBuilder.take).toHaveBeenCalledWith(2);
  });
});
