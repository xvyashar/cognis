import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { FACE_MODEL_DIMENSION } from './face-model.js';
import { Member } from './member.entity.js';

/** One face per member: re-enrolling replaces the stored vector. */
@Entity({ name: 'face_embeddings' })
export class FaceEmbedding {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('face_embeddings_member_uq', { unique: true })
  @Column({ name: 'member_id', type: 'uuid' })
  memberId: string;

  @ManyToOne(() => Member, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'member_id' })
  member: Member;

  /** Never loaded unless selected explicitly, and never returned by the API. */
  @Column({ type: 'vector', length: FACE_MODEL_DIMENSION, select: false })
  embedding: number[];

  @Column({ type: 'text' })
  model: string;

  @Column({ type: 'real', nullable: true })
  quality: number | null;

  @Column({ type: 'text', default: 'upload' })
  source: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
