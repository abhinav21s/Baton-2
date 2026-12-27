import js from '@eslint/js';
import ts from 'typescript-eslint';
export default ts.config({ ignores: ['**/dist/**', 'coverage/**', 'node_modules/**'] }, js.configs.recommended, ...ts.configs.recommended, {
  files: ['**/*.ts', '**/*.mjs'],
  languageOptions: { globals: { console: 'readonly', process: 'readonly', Buffer: 'readonly', URL: 'readonly', setTimeout: 'readonly', performance: 'readonly', TextDecoder: 'readonly' } },
  rules: { '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] }
});
