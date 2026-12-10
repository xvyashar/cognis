import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { AdminUser } from '../admin/admin-user.entity.js';
import { Device } from '../devices/device.entity.js';
import { InitialAuth1795737600000 } from './migrations/1795737600000-initial-auth.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required to run TypeORM commands.');

export default new DataSource({
  type: 'postgres',
  url,
  ssl:
    process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
  entities: [AdminUser, Device],
  migrations: [InitialAuth1795737600000],
});
