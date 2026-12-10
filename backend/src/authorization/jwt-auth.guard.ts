import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { AccessTokenService } from './access-token.service.js';
import type { RequestWithPrincipal } from './principal.js';

const bearerPrefix = 'bearer ';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly tokens: AccessTokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const token = extractBearerToken(request.headers.authorization);
    const principal = token ? await this.tokens.verify(token) : null;

    if (!principal) {
      throw new UnauthorizedException('Authentication required.');
    }

    request.user = principal;
    return true;
  }
}

function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;

  const trimmed = header.trim();
  if (trimmed.length <= bearerPrefix.length) return null;
  if (trimmed.slice(0, bearerPrefix.length).toLowerCase() !== bearerPrefix) {
    return null;
  }

  const token = trimmed.slice(bearerPrefix.length).trim();
  return token.length > 0 ? token : null;
}
