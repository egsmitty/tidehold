import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/**
 * Module boundaries from SPEC.md. Each folder lists the sibling folders it must
 * never import from; breaking one fails `npm run verify`.
 */
const forbid = (files, folders, extra = {}) => ({
  files,
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          ...folders.map((folder) => ({
            regex: `^(\\.\\./)+(src/)?${folder}(/|$)`,
            message: `Boundary: this folder may not import from ${folder}/ (see SPEC.md).`,
          })),
          ...(extra.packages ?? []),
        ],
      },
    ],
    ...extra.rules,
  },
});

const noReact = { regex: '^react', message: 'Boundary: React belongs in src/ui only.' };
const noNode = { regex: '^node:', message: 'Boundary: this code must run in a browser.' };

/** Randomness must come from a seeded generator, so that every game can be replayed. */
const deterministic = {
  'no-restricted-globals': [
    'error',
    ...['window', 'document', 'globalThis', 'self', 'localStorage', 'sessionStorage', 'fetch'],
    ...['performance', 'crypto', 'Date', 'setTimeout', 'setInterval', 'queueMicrotask'],
  ],
  'no-restricted-syntax': [
    'error',
    { selector: 'ImportExpression', message: 'Dynamic imports would slip past the boundaries.' },
  ],
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: 'Use the seeded generator.' },
  ],
};

export default tseslint.config(
  { ignores: ['dist', 'node_modules', '.cache', 'test-results', 'playwright-report', 'release'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['scripts/**', '*.config.*'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
  },
  {
    files: ['app/**'],
    languageOptions: { globals: { process: 'readonly', URL: 'readonly', Response: 'readonly' } },
  },
  forbid(['src/engine/**'], ['bots', 'worker', 'ui', 'shared', 'sim'], {
    packages: [noReact, noNode],
    rules: deterministic,
  }),
  forbid(['src/bots/**'], ['worker', 'ui', 'shared', 'sim'], {
    packages: [noReact, noNode],
    rules: deterministic,
  }),
  forbid(['src/worker/**'], ['ui', 'sim'], { packages: [noReact, noNode] }),
  forbid(['src/shared/**'], ['bots', 'worker', 'ui', 'sim'], { packages: [noReact, noNode] }),
  forbid(['src/ui/**'], ['sim'], { packages: [noNode] }),
  forbid(['sim/**'], ['ui', 'worker'], { packages: [noReact] }),
);
