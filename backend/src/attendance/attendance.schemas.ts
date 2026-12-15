import { z } from 'zod';
import { pageQuerySchema } from '../database/pagination.js';
import { faceEmbeddingSchema } from '../members/face-embedding.schemas.js';
import { FACE_MODEL_ID } from '../members/face-model.js';

const model = z.literal(FACE_MODEL_ID, {
  message: `The face model must be ${FACE_MODEL_ID}.`,
});

export const identifySchema = z.object({
  embedding: faceEmbeddingSchema,
  model,
});

export const checkInSchema = z.object({
  embedding: faceEmbeddingSchema,
  model,
  eventId: z.uuid().nullish(),
});

export const updateAttendanceSchema = z
  .object({
    eventId: z.uuid().nullable().optional(),
    deviceId: z.uuid().nullable().optional(),
    checkedInAt: z.iso.datetime().optional(),
  })
  .refine(
    (value) =>
      value.eventId !== undefined ||
      value.deviceId !== undefined ||
      value.checkedInAt !== undefined,
    { message: 'At least one field must be provided.' },
  );

export const ATTENDANCE_NOT_ATTACHED_TAG = 'not-attached';

const attendanceTags = z
  .string()
  .trim()
  .max(4000)
  .transform((value) => [
    ...new Set(
      value
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ])
  .refine(
    (values) =>
      values.every(
        (value) =>
          value === ATTENDANCE_NOT_ATTACHED_TAG ||
          z.uuid().safeParse(value).success,
      ),
    { message: 'Invalid event tag.' },
  );

export const listAttendanceQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(200).optional(),
  tags: attendanceTags.optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});

export const attendanceEventIdSchema = z.uuid();

export type IdentifyBody = z.infer<typeof identifySchema>;
export type CheckInBody = z.infer<typeof checkInSchema>;
export type UpdateAttendanceBody = z.infer<typeof updateAttendanceSchema>;
export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;
