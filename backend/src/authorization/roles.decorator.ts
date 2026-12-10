import { SetMetadata } from '@nestjs/common';
import type { UserRole } from './principal.js';

export const rolesMetadataKey = 'cognis:roles';

export const Roles = (...roles: UserRole[]) =>
  SetMetadata(rolesMetadataKey, roles);
