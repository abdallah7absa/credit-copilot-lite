import { defineConfig } from 'prisma/config';
import { resolve } from 'node:path';
import dotenv from 'dotenv';

const root = resolve(import.meta.dirname, '..');
dotenv.config({ path: resolve(root, '.env'), quiet: true });
const url = (process.env.DATABASE_URL || 'file:./data/app.db').replace(/^file:/, '');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: `file:${resolve(root, url)}` },
});
