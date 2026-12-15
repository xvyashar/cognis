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
import { CurrentUser } from '../authorization/current-user.decorator.js';
import { JwtAuthGuard } from '../authorization/jwt-auth.guard.js';
import type { DevicePrincipal } from '../authorization/principal.js';
import { Roles } from '../authorization/roles.decorator.js';
import { RolesGuard } from '../authorization/roles.guard.js';
import {
  attendanceEventIdSchema,
  checkInSchema,
  identifySchema,
  listAttendanceQuerySchema,
  updateAttendanceSchema,
  type CheckInBody,
  type IdentifyBody,
  type ListAttendanceQuery,
  type UpdateAttendanceBody,
} from './attendance.schemas.js';
import {
  AttendanceService,
  type AttendanceLogView,
  type CheckInResult,
  type IdentifyResult,
} from './attendance.service.js';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post('attendance/identify')
  @Roles('device')
  @HttpCode(200)
  identify(
    @Body({ schema: identifySchema }) body: IdentifyBody,
  ): Promise<IdentifyResult> {
    return this.attendance.identify(body);
  }

  @Post('attendance')
  @Roles('device')
  checkIn(
    @Body({ schema: checkInSchema }) body: CheckInBody,
    @CurrentUser() user: DevicePrincipal,
  ): Promise<CheckInResult> {
    return this.attendance.checkIn(body, user.id);
  }

  @Get('attendance')
  @Roles('admin')
  list(
    @Query({ schema: listAttendanceQuerySchema }) query: ListAttendanceQuery,
  ): Promise<Paginated<AttendanceLogView>> {
    return this.attendance.listAttendance(query);
  }

  @Get('events/:id/attendance')
  @Roles('admin')
  eventAttendance(
    @Param('id', { schema: attendanceEventIdSchema }) id: string,
    @Query({ schema: listAttendanceQuerySchema }) query: ListAttendanceQuery,
  ): Promise<Paginated<AttendanceLogView>> {
    return this.attendance.eventAttendance(id, query);
  }

  @Patch('attendance/:id')
  @Roles('admin')
  update(
    @Param('id', { schema: attendanceEventIdSchema }) id: string,
    @Body({ schema: updateAttendanceSchema }) body: UpdateAttendanceBody,
  ): Promise<AttendanceLogView> {
    return this.attendance.updateAttendance(id, body);
  }

  @Delete('attendance/:id')
  @Roles('admin')
  @HttpCode(204)
  remove(
    @Param('id', { schema: attendanceEventIdSchema }) id: string,
  ): Promise<void> {
    return this.attendance.removeAttendance(id);
  }
}
