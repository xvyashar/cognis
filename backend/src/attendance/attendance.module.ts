import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Device } from '../devices/device.entity.js';
import { Event } from '../events/event.entity.js';
import { AttendanceController } from './attendance.controller.js';
import { Attendance } from './attendance.entity.js';
import { AttendanceService } from './attendance.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Attendance, Event, Device])],
  controllers: [AttendanceController],
  providers: [AttendanceService],
})
export class AttendanceModule {}
