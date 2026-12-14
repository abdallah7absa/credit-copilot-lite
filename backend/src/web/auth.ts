import {
  createParamDecorator,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Actor } from '../application/approval.service.js';
import type { Role } from '../domain/types.js';

const PUBLIC = 'public';
const ROLES = 'roles';

export const Public = () => SetMetadata(PUBLIC, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
export const OFFICERS: Role[] = ['credit_officer', 'senior_credit_officer'];

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): Actor => context.switchToHttp().getRequest().user,
);

/** Every route needs a valid token unless marked public; some also need a role. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest();
    const [scheme, token] = String(request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Log in first');

    try {
      const { username, role } = await this.jwt.verifyAsync<Actor>(token);
      request.user = { username, role };
    } catch {
      throw new UnauthorizedException('The session is invalid or has expired');
    }

    const allowed = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    if (allowed && !allowed.includes(request.user.role)) {
      throw new ForbiddenException('Your role may not do this');
    }
    return true;
  }
}
