import { z } from 'zod';
import { deviceTokenValidityLimits } from './device-token.js';

const name = z.string().trim().min(1).max(100);
const description = z.string().trim().max(500);
const tokenValidityDays = z
  .number()
  .int()
  .min(deviceTokenValidityLimits.min)
  .max(deviceTokenValidityLimits.max);

export const createDeviceSchema = z.object({
  name,
  description: description.default(''),
  tokenValidityDays,
});

export const updateDeviceSchema = z
  .object({
    name: name.optional(),
    description: description.optional(),
    tokenValidityDays: tokenValidityDays.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const deviceIdSchema = z.uuid();

export type CreateDeviceBody = z.infer<typeof createDeviceSchema>;
export type UpdateDeviceBody = z.infer<typeof updateDeviceSchema>;
