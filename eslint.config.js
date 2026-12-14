import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import pier from './eslint/pier-design.js';
import pierLegacyFiles from './eslint/pier-design-legacy.js';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'docs/figma.design.files/**',
      'supabase/functions/**',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'no-case-declarations': 'warn',
      'prefer-const': 'warn',
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    files: ['src/**/*.tsx'],
    plugins: { pier },
    rules: { 'pier/class-strings': 'error' },
  },
  // Files that broke these rules before the check existed. They warn instead of fail;
  // fix a file, then delete it from the list. New files never go on it.
  ...(pierLegacyFiles.length > 0
    ? [{ files: pierLegacyFiles, rules: { 'pier/class-strings': 'warn' } }]
    : [])
);
