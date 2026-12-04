import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const forbidden = ['window', 'document', 'navigator', 'fetch', 'AudioContext', 'Buffer', 'process', 'global', 'globalThis', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'requestAnimationFrame'];
export default tseslint.config(
  { ignores: ['references/**', '**/generated/**', '**/dist/**', 'dist/**', 'target/**', '.tools/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['scripts/**/*.mjs', '*.mjs', 'examples/desktop-electron/**/*.mjs'], languageOptions: { globals: globals.node } },
  { files: ['scripts/soak.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['tests/**/*.ts', 'tests/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['examples/**/*.js', 'adapters/godot/web/**/*.js', 'apps/studio-ui/**/*.{ts,tsx,js}'], languageOptions: { globals: globals.browser } },
  {
    files: ['packages/contracts/**/*.ts', 'packages/runtime-core/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...forbidden],
      'no-restricted-imports': ['error', { patterns: ['node:*', 'react', 'react-dom', 'three', '@tauri-apps/*', '**/apps/**', '**/tests/**'] }],
    },
  },
  { files: ['packages/backend-web/**/*.ts', 'packages/host-web/**/*.ts', 'packages/runtime-web/**/*.ts', 'examples/**/*.ts'], languageOptions: { globals: globals.browser }, rules: { 'no-restricted-imports': ['error', { patterns: ['node:*', 'react', 'react-dom', 'three', '@tauri-apps/*'] }] } },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }] } },
);
