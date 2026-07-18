/* ESLint config. The single most important rule here is the import boundary:
 * the parser and model layers must stay engine-agnostic so a Cesium backend
 * can be added later without touching them. */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: { browser: true, es2022: true, node: true },
  ignorePatterns: ['dist', 'node_modules', 'src-tauri', '*.cjs'],
  rules: {
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    '@typescript-eslint/no-explicit-any': 'warn',
  },
  overrides: [
    {
      // Enforce the engine-agnostic boundary: model + parser may not depend on
      // any rendering engine or the render layer.
      files: ['src/model/**/*.ts', 'src/parser/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['maplibre-gl', 'cesium', '**/render/**', '**/render'],
                message:
                  'model/ and parser/ must stay engine-agnostic — no imports from render layers or map engines.',
              },
            ],
          },
        ],
      },
    },
  ],
};
