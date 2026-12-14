import { Body, Controller, Inject, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';
import { AuthService } from '../application/auth.service.js';
import { Public } from './auth.js';
import { ApiZodBody, ZodBody } from './validation.js';

const loginSchema = z.object({ username: z.string().min(1), password: z.string().min(1).max(200) });

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  @Public()
  @Post('login')
  @ApiZodBody(loginSchema)
  async login(@Body(new ZodBody(loginSchema)) body: z.infer<typeof loginSchema>) {
    const user = await this.auth.checkPassword(body.username, body.password);
    if (!user) throw new UnauthorizedException('Wrong username or password');
    return { token: await this.jwt.signAsync(user), ...user };
  }
}
