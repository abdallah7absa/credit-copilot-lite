import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Role } from '../domain/types.js';
import type { PrismaService } from '../infrastructure/database/prisma.service.js';

const derive = promisify(scrypt) as (
  password: string,
  salt: string,
  length: number,
) => Promise<Buffer>;
const KEY_LENGTH = 64;

export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /** Stored as salt:hash. The password itself is never stored. */
  async saveUser(username: string, password: string, role: Role): Promise<void> {
    const salt = randomBytes(16).toString('hex');
    const passwordHash = `${salt}:${(await derive(password, salt, KEY_LENGTH)).toString('hex')}`;
    await this.prisma.user.upsert({
      where: { username },
      create: { username, passwordHash, role },
      update: { passwordHash, role },
    });
  }

  async checkPassword(username: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { username } });
    if (!user) return null;
    const [salt, hash] = user.passwordHash.split(':');
    const matches = timingSafeEqual(
      await derive(password, salt, KEY_LENGTH),
      Buffer.from(hash, 'hex'),
    );
    return matches ? { username, role: user.role as Role } : null;
  }
}
