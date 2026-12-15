import config from '@easyhisaab/config/eslint';

export default [
  ...config,
  {
    // Core is copied into other products as-is, so it must not depend on any feature module.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/modules/**'],
              message: 'core/ must not import from modules/.',
            },
          ],
        },
      ],
    },
  },
];
