import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../authorization/jwt-auth.guard.js';
import { Roles } from '../authorization/roles.decorator.js';
import { RolesGuard } from '../authorization/roles.guard.js';
import {
  createEventSchema,
  eventIdSchema,
  updateEventSchema,
  type CreateEventBody,
  type UpdateEventBody,
} from './event.schemas.js';
import { EventsService, type EventView } from './events.service.js';

@Controller('events')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  list(): Promise<EventView[]> {
    return this.events.list();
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
