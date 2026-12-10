import { z } from 'zod';

export const adminLoginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

export const deviceLoginSchema = z.object({
  token: z.string().trim().min(1).max(200),
});

export type AdminLoginBody = z.infer<typeof adminLoginSchema>;
export type DeviceLoginBody = z.infer<typeof deviceLoginSchema>;
