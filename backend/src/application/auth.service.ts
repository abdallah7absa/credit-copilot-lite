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
const DUMMY_SALT = randomBytes(16).toString('hex');
const DUMMY_HASH = randomBytes(KEY_LENGTH).toString('hex');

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
    // An unknown username still costs one scrypt run, so the response time does not reveal
    // which usernames exist.
    const [salt, hash] = user ? user.passwordHash.split(':') : [DUMMY_SALT, DUMMY_HASH];
    const expected = Buffer.from(hash, 'hex');
    const actual = await derive(password, salt, KEY_LENGTH);
    const matches = expected.length === actual.length && timingSafeEqual(actual, expected);
    return user && matches ? { username, role: user.role as Role } : null;
  }
}
