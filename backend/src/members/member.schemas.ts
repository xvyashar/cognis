import { z } from 'zod';

const fullName = z.string().trim().min(1).max(200);

const identifier = z
  .string()
  .trim()
  .max(100)
  .transform((value) => (value === '' ? null : value));

const email = z
  .string()
  .trim()
  .max(200)
  .refine(
    (value) => value === '' || z.email().safeParse(value).success,
    'Enter a valid email address.',
  )
  .transform((value) => (value === '' ? null : value));

export const createMemberSchema = z.object({
  fullName,
  identifier: identifier.optional(),
  email: email.optional(),
});

export const updateMemberSchema = z
  .object({
    fullName: fullName.optional(),
    identifier: identifier.optional(),
    email: email.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const memberIdSchema = z.uuid();

export type CreateMemberBody = z.infer<typeof createMemberSchema>;
export type UpdateMemberBody = z.infer<typeof updateMemberSchema>;
