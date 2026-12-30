import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/dist/**', '**/.wrangler/**', '**/node_modules/**', 'test-results/**'] },
  js.configs.recommended,
  ...ts.configs.recommendedTypeChecked.map((c) => ({
    ...c,
    files: ['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'],
  })),
  {
    files: ['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: true }],
    },
  },
  { files: ['apps/*/test/**/*.ts'], extends: [ts.configs.recommended] },
  {
    files: ['**/*.mjs', '*.js'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        setTimeout: 'readonly',
        performance: 'readonly',
        WebSocket: 'readonly',
        document: 'readonly',
        window: 'readonly',
        Event: 'readonly',
      },
    },
  },
  {
    // Código que roda dentro do navegador e do service worker, via evaluate().
    files: ['tests/e2e/*.mjs'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'btoa',
          'localStorage',
          'NodeFilter',
          'location',
          'crypto',
          'PushManager',
          'PushEvent',
          'ExtendableEvent',
          'self',
        ].map((k) => [k, 'readonly']),
      ),
    },
  },
  {
    files: ['apps/web/public/boot.js'],
    languageOptions: {
      globals: {
        addEventListener: 'readonly',
        sessionStorage: 'readonly',
        localStorage: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        location: 'readonly',
        setTimeout: 'readonly',
        performance: 'readonly',
        WebSocket: 'readonly',
      },
    },
  },
);
