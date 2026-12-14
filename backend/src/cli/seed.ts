import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp } from '../app.js';
import { ApplicationService } from '../application/application.service.js';
import { AuthService } from '../application/auth.service.js';
import { IngestionService } from '../application/ingestion.service.js';
import { loadConfig } from '../config.js';
import { InvalidApplication } from '../domain/errors.js';
import type { Role } from '../domain/types.js';

/** Creates the demo accounts, ingests the policy documents and loads the five applications. */
const config = loadConfig();
const app = await createApp(config, undefined, { quiet: true });
await app.init();

const accounts: [string, string | undefined, Role][] = [
  ['loan.officer', config.LOAN_OFFICER_PASSWORD, 'loan_officer'],
  ['credit.officer', config.CREDIT_OFFICER_PASSWORD, 'credit_officer'],
  ['senior.officer', config.SENIOR_OFFICER_PASSWORD, 'senior_credit_officer'],
];
for (const [username, password, role] of accounts) {
  if (!password) throw new Error(`Set a password for ${username} in .env`);
  await app.get(AuthService).saveUser(username, password, role);
  console.log(`user ${username} (${role})`);
}

let failed = 0;
for (const report of await app.get(IngestionService).ingestAll()) {
  console.log(`${report.status.padEnd(9)} ${report.fileName} (${report.chunks} chunks)`);
  if (report.error) console.log(`          ${report.error}`);
  if (report.status === 'failed') failed++;
}

const folder = join(config.CORPUS_DIR, 'applications');
for (const fileName of (await readdir(folder)).filter((f) => f.endsWith('.pdf')).sort()) {
  try {
    const bytes = await readFile(join(folder, fileName));
    const { id } = await app.get(ApplicationService).submit(bytes, 'loan.officer');
    console.log(`application ${id} loaded`);
  } catch (error) {
    if (!(error instanceof InvalidApplication)) throw error;
    console.log(`application ${fileName}: ${error.message}`);
  }
}

await app.close();
if (failed > 0) process.exitCode = 1;
