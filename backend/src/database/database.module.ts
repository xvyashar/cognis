import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, type TypeOrmModuleOptions } from '@nestjs/typeorm';
import { InitialAuth1795737600000 } from './migrations/1795737600000-initial-auth.js';
import { Members1795737601000 } from './migrations/1795737601000-members.js';
import { FaceEmbeddings1795737602000 } from './migrations/1795737602000-face-embeddings.js';
import { Events1795737603000 } from './migrations/1795737603000-events.js';
import { Attendance1795737604000 } from './migrations/1795737604000-attendance.js';
import { AttendanceOptionalEvent1795737605000 } from './migrations/1795737605000-attendance-optional-event.js';
import { AttendanceOccurrence1795737606000 } from './migrations/1795737606000-attendance-occurrence.js';
import { AttendanceDevice1795737607000 } from './migrations/1795737607000-attendance-device.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): TypeOrmModuleOptions => ({
        type: 'postgres',
        url: config.getOrThrow<string>('DATABASE_URL'),
        ssl:
          config.getOrThrow<string>('DATABASE_SSL') === 'true'
            ? { rejectUnauthorized: false }
            : false,
        autoLoadEntities: true,
        synchronize: false,
        migrationsRun: true,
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
      }),
    }),
  ],
})
export class DatabaseModule {}
