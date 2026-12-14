import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**'] },
  js.configs.recommended,
  { files: ['**/*.{js,jsx}'] },
  { languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } } },
  { files: ['apps/web/src/**/*.{js,jsx}'], languageOptions: { globals: { ...globals.browser }, parserOptions: { ecmaFeatures: { jsx: true } } } },
  { files: ['**/*.jsx'], languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } },
];
