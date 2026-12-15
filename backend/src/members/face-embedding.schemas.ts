import { z } from 'zod';
import { FACE_MODEL_DIMENSION, FACE_MODEL_ID } from './face-model.js';

export const faceEmbeddingSchema = z
  .array(z.number().finite())
  .length(FACE_MODEL_DIMENSION, 'The embedding must have 128 values.');

export const enrollFaceSchema = z.object({
  embedding: faceEmbeddingSchema,
  model: z.literal(FACE_MODEL_ID, {
    message: `The face model must be ${FACE_MODEL_ID}.`,
  }),
  quality: z.number().min(0).max(100),
  source: z.enum(['camera', 'upload']),
});

export const checkFaceSchema = z.object({
  embedding: faceEmbeddingSchema,
  excludeMemberId: z.uuid().optional(),
});

export type EnrollFaceBody = z.infer<typeof enrollFaceSchema>;
export type CheckFaceBody = z.infer<typeof checkFaceSchema>;
