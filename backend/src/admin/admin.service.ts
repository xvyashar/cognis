import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { isUniqueViolation } from '../database/query-errors.js';
import { AdminUser } from './admin-user.entity.js';
import type { UpdateAdminAccountBody } from './admin.schemas.js';
import { hashPassword, verifyPassword } from './password.js';

export type AdminAccountView = {
  username: string;
  createdAt: string;
  updatedAt: string;
};

export function toAdminAccountView(admin: AdminUser): AdminAccountView {
  return {
    username: admin.username,
    createdAt: admin.createdAt.toISOString(),
    updatedAt: admin.updatedAt.toISOString(),
  };
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(AdminUser)
    private readonly admins: Repository<AdminUser>,
  ) {}

  findByUsername(username: string): Promise<AdminUser | null> {
    return this.admins.findOne({ where: { username } });
  }

  /**
   * Creates the admin from the environment on a fresh install. Once an admin
   * exists, the console owns the credentials, so a restart never resets them.
   */
  async ensureInitialAdmin(username: string, password: string): Promise<void> {
    if ((await this.admins.count()) > 0) return;

    await this.admins.save(
      this.admins.create({
        username,
        passwordHash: await hashPassword(password),
      }),
    );
  }

  async getAccount(id: string): Promise<AdminUser> {
    const admin = await this.admins.findOne({ where: { id } });
    if (!admin) throw new NotFoundException('Admin account not found.');
    return admin;
  }

  async updateAccount(
    id: string,
    input: UpdateAdminAccountBody,
  ): Promise<AdminUser> {
    const admin = await this.getAccount(id);

    if (!(await verifyPassword(input.currentPassword, admin.passwordHash))) {
      throw new UnauthorizedException('The current password is not correct.');
    }

    if (input.username !== undefined) admin.username = input.username;
    if (input.newPassword !== undefined) {
      admin.passwordHash = await hashPassword(input.newPassword);
    }

    try {
      return await this.admins.save(admin);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('That username is already taken.');
      }
      throw error;
    }
  }
}
