import { Body, Controller, Inject, Logger, Post, Req, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';
import { AuthService } from '../application/auth.service.js';
import { LoginThrottle } from '../application/login-throttle.js';
import { Public } from './auth.js';
import { ApiZodBody, ZodBody } from './validation.js';

const loginSchema = z.object({
  // Letters, digits, dots, dashes and underscores only: nothing that could forge a log line.
  username: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/, 'Wrong username or password'),
  password: z.string().min(1).max(200),
});

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger('Login');

  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(LoginThrottle) private readonly throttle: LoginThrottle,
  ) {}

  @Public()
  @Post('login')
  @ApiZodBody(loginSchema)
  async login(
    @Body(new ZodBody(loginSchema)) body: z.infer<typeof loginSchema>,
    @Req() request: { requestId: string },
  ) {
    const { username, password } = body;
    // A locked username is refused before the password is even checked.
    this.throttle.check(username);

    const user = await this.auth.checkPassword(username, password);
    if (!user) {
      const { failures, attemptsLeft } = this.throttle.recordFailure(username);
      this.logger.warn(`${request.requestId} failed sign-in for "${username}" (${failures})`);
      // The last allowed failure locks the username: say so now, not on the next try.
      if (attemptsLeft === 0) this.throttle.check(username);
      const attempts = `${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'}`;
      throw new UnauthorizedException(
        `Wrong username or password. ${attempts} left before sign-in is locked for ` +
          `${this.throttle.lockMinutes} minutes.`,
      );
    }

    this.throttle.recordSuccess(username);
    return { token: await this.jwt.signAsync(user), ...user };
  }
}
