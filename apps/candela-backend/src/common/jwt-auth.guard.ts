import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Request } from 'express';
import { IsNull, Repository } from 'typeorm';
import { ACCESS_COOKIE } from './cookies';
import { IS_PUBLIC_KEY } from './decorators';
import { RefreshToken } from '../entities/refresh-token.entity';
import { User } from '../entities/user.entity';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.readAccessToken(request);
    if (!token) {
      throw new UnauthorizedException('Not signed in');
    }

    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string; sv?: number; sid?: string }>(token);
      const user = await this.users.findOne({ where: { id: payload.sub } });
      // Tokens issued before the claim existed belong to version 0.
      if (!user || (payload.sv ?? 0) !== user.sessionVersion) {
        throw new UnauthorizedException('Not signed in');
      }
      // Tokens issued before the claim existed stay valid until they expire.
      if (payload.sid && !(await this.isSessionOpen(payload.sid))) {
        throw new UnauthorizedException('Not signed in');
      }
      (request as Request & { user: User }).user = user;
      return true;
    } catch {
      throw new UnauthorizedException('Session expired');
    }
  }

  /** False once the session's refresh token was revoked by signing out or replaced by a refresh. */
  private isSessionOpen(sessionId: string): Promise<boolean> {
    return this.users.manager.getRepository(RefreshToken).exists({
      where: { id: sessionId, revokedAt: IsNull() },
    });
  }

  private readAccessToken(request: Request): string | null {
    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      const token = header.slice(7).trim();
      if (token.length > 0) {
        return token;
      }
    }
    const cookieToken = request.cookies?.[ACCESS_COOKIE];
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      return cookieToken;
    }
    return null;
  }
}
