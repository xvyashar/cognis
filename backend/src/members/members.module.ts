import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FaceEmbedding } from './face-embedding.entity.js';
import { FaceEmbeddingsService } from './face-embeddings.service.js';
import { Member } from './member.entity.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Member, FaceEmbedding])],
  controllers: [MembersController],
  providers: [MembersService, FaceEmbeddingsService],
  exports: [MembersService, FaceEmbeddingsService],
})
export class MembersModule {}
