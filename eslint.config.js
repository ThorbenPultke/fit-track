import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const platformGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'indexedDB',
  'process',
  'Buffer',
];

export default tseslint.config(
  { ignores: ['**/dist', '**/coverage', '**/node_modules', '**/test-results'] },
  js.configs.recommended,
  tseslint.configs.strict,
  { files: ['apps/web/**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended },
  {
    // Shared packages run in browsers, phone apps and Node, so they stay platform-free.
    files: ['packages/*/src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...platformGlobals],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(node:|react($|/|-)|dexie|fastify|drizzle|postgres)',
              message: 'Shared packages must stay platform-independent.',
            },
          ],
        },
      ],
    },
  },
);
