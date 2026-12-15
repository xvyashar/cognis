import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import { Member } from '../members/member.entity.js';
import { Event } from './event.entity.js';
import type { CreateEventBody, UpdateEventBody } from './event.schemas.js';

export type EventView = {
  id: string;
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
  isOpen: boolean;
  isRepeating: boolean;
  repeatDays: number[];
  memberIds: string[];
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private readonly events: Repository<Event>,
    @InjectRepository(Member)
    private readonly members: Repository<Member>,
  ) {}

  async list(): Promise<EventView[]> {
    const events = await this.events.find({
      relations: { members: true },
      order: { startsAt: 'ASC' },
    });

    return events.map(toEventView);
  }

  async findOne(id: string): Promise<EventView> {
    return toEventView(await this.findById(id));
  }

  async create(input: CreateEventBody): Promise<EventView> {
    const event = this.events.create({
      name: input.name,
      description: input.description ?? null,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      isOpen: input.isOpen,
      isRepeating: input.isRepeating,
      repeatDays: input.repeatDays,
      members: await this.resolveMembers(input.memberIds),
    });

    return toEventView(await this.events.save(event));
  }

  async update(id: string, input: UpdateEventBody): Promise<EventView> {
    const event = await this.findById(id);

    if (input.name !== undefined) event.name = input.name;
    if (input.description !== undefined) {
      event.description = input.description;
    }
    if (input.startsAt !== undefined) event.startsAt = new Date(input.startsAt);
    if (input.endsAt !== undefined) event.endsAt = new Date(input.endsAt);
    if (input.isOpen !== undefined) event.isOpen = input.isOpen;
    if (input.isRepeating !== undefined) event.isRepeating = input.isRepeating;
    if (input.repeatDays !== undefined) event.repeatDays = input.repeatDays;
    if (input.memberIds !== undefined) {
      event.members = await this.resolveMembers(input.memberIds);
    }

    return toEventView(await this.events.save(event));
  }

  async remove(id: string): Promise<void> {
    const event = await this.findById(id);
    await this.events.remove(event);
  }

  private async findById(id: string): Promise<Event> {
    const event = await this.events.findOne({
      where: { id },
      relations: { members: true },
    });

    if (!event) throw new NotFoundException('Event not found.');

    return event;
  }

  private async resolveMembers(ids: string[]): Promise<Member[]> {
    if (ids.length === 0) return [];

    const members = await this.members.findBy({ id: In(ids) });
    if (members.length !== ids.length) {
      throw new BadRequestException('One or more members do not exist.');
    }

    return members;
  }
}

export function toEventView(event: Event): EventView {
  return {
    id: event.id,
    name: event.name,
    description: event.description ?? '',
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    isOpen: event.isOpen,
    isRepeating: event.isRepeating,
    repeatDays: event.repeatDays ?? [],
    memberIds: (event.members ?? []).map((member) => member.id),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}
