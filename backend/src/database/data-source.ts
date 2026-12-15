import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { AdminUser } from '../admin/admin-user.entity.js';
import { Attendance } from '../attendance/attendance.entity.js';
import { Device } from '../devices/device.entity.js';
import { Event } from '../events/event.entity.js';
import { FaceEmbedding } from '../members/face-embedding.entity.js';
import { Member } from '../members/member.entity.js';
import { InitialAuth1795737600000 } from './migrations/1795737600000-initial-auth.js';
import { Members1795737601000 } from './migrations/1795737601000-members.js';
import { FaceEmbeddings1795737602000 } from './migrations/1795737602000-face-embeddings.js';
import { Events1795737603000 } from './migrations/1795737603000-events.js';
import { Attendance1795737604000 } from './migrations/1795737604000-attendance.js';
import { AttendanceOptionalEvent1795737605000 } from './migrations/1795737605000-attendance-optional-event.js';
import { AttendanceOccurrence1795737606000 } from './migrations/1795737606000-attendance-occurrence.js';
import { AttendanceDevice1795737607000 } from './migrations/1795737607000-attendance-device.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required to run TypeORM commands.');

export default new DataSource({
  type: 'postgres',
  url,
  ssl:
    process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
  entities: [AdminUser, Device, Member, FaceEmbedding, Event, Attendance],
  migrations: [
    InitialAuth1795737600000,
    Members1795737601000,
    FaceEmbeddings1795737602000,
    Events1795737603000,
    Attendance1795737604000,
    AttendanceOptionalEvent1795737605000,
    AttendanceOccurrence1795737606000,
    AttendanceDevice1795737607000,
  ],
});
