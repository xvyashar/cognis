import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type {
  AuthenticatedPrincipal,
  RequestWithPrincipal,
} from './principal.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal => {
    const { user } = context.switchToHttp().getRequest<RequestWithPrincipal>();
    if (!user) throw new Error('CurrentUser requires JwtAuthGuard.');

    return user;
  },
);
