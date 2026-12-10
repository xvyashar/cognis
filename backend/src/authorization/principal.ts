import type { Request } from 'express';

export type UserRole = 'admin' | 'device';

export type AdminPrincipal = {
  role: 'admin';
  id: string;
  username: string;
};

export type DevicePrincipal = {
  role: 'device';
  id: string;
  name: string;
};

export type AuthenticatedPrincipal = AdminPrincipal | DevicePrincipal;

export interface RequestWithPrincipal extends Request {
  user?: AuthenticatedPrincipal;
}
