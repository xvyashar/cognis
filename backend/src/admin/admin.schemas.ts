import { z } from 'zod';

const username = z.string().trim().min(1).max(100);
const password = z.string().min(1).max(200);

export const updateAdminAccountSchema = z.object({
  currentPassword: password,
  username: username.optional(),
  newPassword: z.string().min(8).max(200).optional(),
});

export type UpdateAdminAccountBody = z.infer<typeof updateAdminAccountSchema>;
