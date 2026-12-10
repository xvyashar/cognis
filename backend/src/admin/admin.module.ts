import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminController } from './admin.controller.js';
import { AdminSeederService } from './admin-seeder.service.js';
import { AdminUser } from './admin-user.entity.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([AdminUser])],
  controllers: [AdminController],
  providers: [AdminService, AdminSeederService],
  exports: [AdminService],
})
export class AdminModule {}
