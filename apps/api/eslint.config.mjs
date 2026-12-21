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
  {
    // Modules reach tenant-scoped tables only through TenantRepository, which adds the tenant filter.
    files: ['src/modules/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@nestjs/typeorm',
              message:
                'Use TenancyModule.forFeature() and @InjectTenantRepository() instead.',
            },
            {
              name: 'typeorm',
              importNames: ['Repository', 'DataSource', 'EntityManager'],
              message:
                'Use TenantRepository so every query is limited to the current tenant.',
            },
          ],
        },
      ],
    },
  },
];
