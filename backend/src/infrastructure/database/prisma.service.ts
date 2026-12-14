import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { OnModuleDestroy } from '@nestjs/common';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../../generated/prisma/client.js';

export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(databaseUrl: string) {
    mkdirSync(dirname(databaseUrl.replace(/^file:/, '')), { recursive: true });
    super({ adapter: new PrismaBetterSqlite3({ url: databaseUrl }) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
