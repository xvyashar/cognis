import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { Paginated } from '../database/pagination.js';
import { JwtAuthGuard } from '../authorization/jwt-auth.guard.js';
import { Roles } from '../authorization/roles.decorator.js';
import { RolesGuard } from '../authorization/roles.guard.js';
import {
  createEventSchema,
  eventIdSchema,
  listEventsQuerySchema,
  updateEventSchema,
  type CreateEventBody,
  type ListEventsQuery,
  type UpdateEventBody,
} from './event.schemas.js';
import { EventsService, type EventView } from './events.service.js';

@Controller('events')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  list(
    @Query({ schema: listEventsQuerySchema }) query: ListEventsQuery,
  ): Promise<Paginated<EventView>> {
    return this.events.list(query);
  }

  @Post()
  create(
    @Body({ schema: createEventSchema }) body: CreateEventBody,
  ): Promise<EventView> {
    return this.events.create(body);
  }

  @Get(':id')
  findOne(
    @Param('id', { schema: eventIdSchema }) id: string,
  ): Promise<EventView> {
    return this.events.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: eventIdSchema }) id: string,
    @Body({ schema: updateEventSchema }) body: UpdateEventBody,
  ): Promise<EventView> {
    return this.events.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', { schema: eventIdSchema }) id: string,
  ): Promise<void> {
    await this.events.remove(id);
  }
}
