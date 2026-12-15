import { z } from 'zod';
import { pageQuerySchema } from '../database/pagination.js';

const name = z.string().trim().min(1).max(200);

const description = z
  .string()
  .trim()
  .max(2000)
  .transform((value) => (value === '' ? null : value));

const isoDateTime = z.iso.datetime();

const repeatDays = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));

const memberIds = z
  .array(z.uuid())
  .max(1000)
  .transform((ids) => [...new Set(ids)]);

export const createEventSchema = z
  .object({
    name,
    description: description.optional(),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    isOpen: z.boolean(),
    isRepeating: z.boolean(),
    repeatDays: repeatDays.default([]),
    memberIds: memberIds.default([]),
  })
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
    message: 'End time must be after the start time.',
    path: ['endsAt'],
  })
  .refine((value) => value.isOpen || value.memberIds.length > 0, {
    message: 'Select at least one allowed member.',
    path: ['memberIds'],
  })
  .refine((value) => !value.isRepeating || value.repeatDays.length > 0, {
    message: 'Select at least one repeat day.',
    path: ['repeatDays'],
  });

export const updateEventSchema = z
  .object({
    name: name.optional(),
    description: description.optional(),
    startsAt: isoDateTime.optional(),
    endsAt: isoDateTime.optional(),
    isOpen: z.boolean().optional(),
    isRepeating: z.boolean().optional(),
    repeatDays: repeatDays.optional(),
    memberIds: memberIds.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  })
  .refine(
    (value) =>
      value.isOpen !== false ||
      value.memberIds === undefined ||
      value.memberIds.length > 0,
    { message: 'Select at least one allowed member.', path: ['memberIds'] },
  )
  .refine(
    (value) =>
      value.isRepeating !== true ||
      value.repeatDays === undefined ||
      value.repeatDays.length > 0,
    { message: 'Select at least one repeat day.', path: ['repeatDays'] },
  );

export const listEventsQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(200).optional(),
});

export const eventIdSchema = z.uuid();

export type CreateEventBody = z.infer<typeof createEventSchema>;
export type UpdateEventBody = z.infer<typeof updateEventSchema>;
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
