import { resolve } from 'node:path';
import { loadConfig, ROOT } from '../src/config.js';

const base = { JWT_SECRET: 'a-secret-of-enough-length', LLM_PROVIDER: 'fake' };

describe('loadConfig', () => {
  it('resolves storage paths against the repository root', () => {
    const config = loadConfig(base);

    expect(config.DATABASE_URL).toBe(`file:${resolve(ROOT, 'data/app.db')}`);
    expect(config.CORPUS_DIR).toBe(resolve(ROOT, 'corpus'));
  });

  it('needs a Gemini key only for the gemini provider', () => {
    const gemini = { ...base, LLM_PROVIDER: 'gemini', GEMINI_API_KEY: '' };

    expect(() => loadConfig(gemini)).toThrow(/GEMINI_API_KEY/);
    expect(() => loadConfig(base)).not.toThrow();
  });

  it('refuses to start without a signing secret', () => {
    expect(() => loadConfig({ LLM_PROVIDER: 'fake' })).toThrow(/JWT_SECRET/);
  });
});
