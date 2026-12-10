import type { ExecutionContext } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';

/**
 * For public routes that show a little more to signed-in visitors (which
 * comments are theirs, what they may delete). Without an Authorization
 * header the request goes through anonymously (`request.user` stays unset).
 * A header that is present but invalid or expired is still a 401, so the web
 * app refreshes its token instead of silently seeing the anonymous view.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  override canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.headers?.authorization) return true;
    return super.canActivate(context);
  }
}
