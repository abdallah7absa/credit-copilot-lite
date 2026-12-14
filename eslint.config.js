import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/generated/**', '**/coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The domain layer stays pure: no framework, database, LLM or vector store.
    files: ['backend/src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\./|zod$|decimal\\.js$)',
              message: 'Domain code may import only other domain files, zod and decimal.js.',
            },
          ],
        },
      ],
    },
  },
);
