import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Device } from '../devices/device.entity.js';
import { Event } from '../events/event.entity.js';
import { FaceEmbedding } from '../members/face-embedding.entity.js';
import { Member } from '../members/member.entity.js';

@Entity({ name: 'attendance' })
@Unique('attendance_event_member_occurrence_uq', [
  'eventId',
  'memberId',
  'occurrenceDate',
])
export class Attendance {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('attendance_event_idx')
  @Column({ name: 'event_id', type: 'uuid', nullable: true })
  eventId: string | null;

  @ManyToOne(() => Event, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'event_id' })
  event: Event | null;

  @Index('attendance_device_idx')
  @Column({ name: 'device_id', type: 'uuid', nullable: true })
  deviceId: string | null;

  @ManyToOne(() => Device, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'device_id' })
  device: Device | null;

  @Index('attendance_member_idx')
  @Column({ name: 'member_id', type: 'uuid' })
  memberId: string;

  @ManyToOne(() => Member, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'member_id' })
  member: Member;

  @Column({ name: 'occurrence_date', type: 'date', nullable: true })
  occurrenceDate: string | null;

  @Column({ name: 'matched_embedding_id', type: 'uuid', nullable: true })
  matchedEmbeddingId: string | null;

  @ManyToOne(() => FaceEmbedding, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'matched_embedding_id' })
  matchedEmbedding: FaceEmbedding | null;

  @CreateDateColumn({ name: 'checked_in_at', type: 'timestamptz' })
  checkedInAt: Date;

  @Column({ name: 'similarity_score', type: 'real' })
  similarityScore: number;

  @Column({ type: 'text', default: 'face' })
  source: string;
}
