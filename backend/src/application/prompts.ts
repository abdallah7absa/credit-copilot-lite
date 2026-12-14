import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function loadPrompts(directory: string) {
  const read = (name: string) => readFileSync(join(directory, `${name}.txt`), 'utf8');
  return { extract: read('extract'), answer: read('answer'), memo: read('memo') };
}

export type Prompts = ReturnType<typeof loadPrompts>;
export const PROMPTS = Symbol('PROMPTS');
