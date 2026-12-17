import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import jsxA11y from 'eslint-plugin-jsx-a11y';

export default tseslint.config(
  // website/ is the public website, a separate Next.js app linted with its own config.
  { ignores: ['dist', 'coverage', 'playwright-report', 'test-results', 'website'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // Plain scripts the browser loads as they are (public/).
  { files: ['public/**/*.js'], languageOptions: { globals: globals.browser } },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }]
    }
  },
  { files: ['src/**/*.tsx'], ...jsxA11y.flatConfigs.recommended },
  {
    // Screens, hooks and helpers reach records only through repositories, so turning mocks off and pointing
    // VITE_API_URL at a backend is the whole switch. Only the mock layer may read src/data or call the engines.
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/data/**',
      'src/mocks/**',
      'src/features/*/engine.ts',
      'src/features/operations/engine/*.ts',
      'src/features/backoffice/engine/*.ts',
      'src/features/engineUtils.ts',
      'src/features/accounting/bankAccounts.ts',
      'src/features/accounting/periodClose.ts',
      'src/features/accounting/managementReports.ts',
      'src/features/accounting/budgets.ts',
      'src/features/handoff/gate.ts',
      'src/features/store/reservationMoves.ts',
      'src/features/store/counts.ts',
      'src/features/store/stockQty.ts',
      'src/features/store/lots.ts',
      'src/features/store/tracking.ts',
      'src/features/store/barcodes.ts',
      'src/features/procurement/supplierRating.ts',
      'src/features/procurement/supplierRecords.ts',
      'src/features/procurement/srfForms.ts',
      'src/features/backoffice/metrics.ts',
      'src/features/backoffice/pending.ts',
      'src/features/dashboard/buildDashboard.ts',
      'src/features/workspace/calendar.ts',
      'src/features/hr/hrRecords.ts',
      'src/features/hr/payEngine.ts',
      'src/features/hr/hrLetters.ts',
      'src/features/finance/advances.ts',
      'src/features/finance/creditControl.ts',
      'src/features/hr/payLines.ts',
      'src/features/hr/timeEngine.ts',
      'src/features/service/serviceRecords.ts',
      'src/features/service/paidWork.ts',
      'src/features/service/serviceCosts.ts',
      'src/features/items/itemCodes.ts',
      'src/**/*.test.{ts,tsx}'
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/data/*'],
              allowTypeImports: true,
              message: 'Read records through a repository hook. Only the mock layer may import src/data.'
            },
            {
              group: [
                '**/engine',
                '**/handoff/gate',
                '**/backoffice/metrics',
                '**/backoffice/pending',
                '**/buildDashboard',
                '**/mocks/*'
              ],
              allowTypeImports: true,
              message: 'Use the module repository. Only src/mocks may call the engines.'
            }
          ]
        }
      ]
    }
  },
  { files: ['*.{js,ts}', 'e2e/**/*.ts', 'scripts/**/*.mjs'], languageOptions: { globals: globals.node } }
);
