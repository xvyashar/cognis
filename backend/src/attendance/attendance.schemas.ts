import { z } from 'zod';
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

export const attendanceEventIdSchema = z.uuid();

export type IdentifyBody = z.infer<typeof identifySchema>;
export type CheckInBody = z.infer<typeof checkInSchema>;
