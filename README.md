# Apexaora ERP

Apexaora Contracting – Building a Better Tomorrow. A company management system for a building contractor: new construction, fit-out and renovation, and infrastructure and site works. It follows one project from the first enquiry to handover and the maintenance contract: sales, estimation and tendering (site surveys, BOQ, quotations), contracts, projects and the programme, site operations, interim payment certificates, subcontractors, procurement, stock, plant and equipment, finance, HR and customer service.

Work is broken down by trade (`SystemId` in code, "trade" on screen): excavation and earthworks, concrete and structure, masonry, waterproofing, finishes, doors, windows and aluminium, electrical, plumbing and drainage, HVAC, fire fighting and alarm, external works, and roads and utilities (`src/config/systems.ts`). Projects are of three types (`src/config/projectTypes.ts`): building construction, fit-out and renovation, and infrastructure and site works, each with its own revenue account.

The app is a frontend only. Local development and browser tests run on in-memory mock data, so records you add there are lost when the page reloads. Production builds call the API configured by `VITE_API_URL`. It supports Arabic (RTL) and English (LTR), and dark and light themes. Dark is the default.

The company operates in the UAE only: branches in Dubai (HQ) and Abu Dhabi, cities across the seven emirates (`src/config/cities.ts`), one invoicing entity with a UAE TRN (`src/config/company.ts`), 5% UAE VAT, and every amount in UAE dirham (AED, shown as د.إ in Arabic). There is no currency conversion.

## This repository

The repository holds two apps, each with its own `package.json`, lockfile and tools:

| Folder      | App                                                                                     | Read                                     |
| ----------- | --------------------------------------------------------------------------------------- | ---------------------------------------- |
| `/`         | The ERP (this file): the dashboard staff sign in to. React and Vite.                    | this file                                |
| `website/`  | The public website of Apexaora Contracting: services, projects, estimator, enquiries. Next.js. | [`website/README.md`](website/README.md) |

Run `npm install` in each folder you work on. The ERP's lint, formatting and tests skip `website/`, and the website is checked by its own job in CI. On a host such as Vercel, make two projects from this repository: the ERP with the root directory `/`, and the website with the root directory `website`.

## Stack

| Area        | Tools                                                      |
| ----------- | ---------------------------------------------------------- |
| App         | React 19, TypeScript 6, Vite 8                             |
| Styling     | Tailwind CSS 4, self-hosted Inter and IBM Plex Sans Arabic |
| State       | Redux Toolkit for UI state, TanStack Query for records     |
| Routing     | TanStack Router                                            |
| Tables      | TanStack Table 9                                           |
| Forms       | TanStack Form 1, Zod 4                                     |
| Charts      | Recharts 3                                                 |
| Translation | i18next                                                    |
| Tests       | Vitest, Testing Library, Playwright                        |

Exact versions are in `package.json`.

## Getting started

You need Node.js 24 or later.

```bash
npm install
npm run dev
```

The app opens at http://localhost:5173. Sign in with `ceo@demo.local` and password `Demo123!`. Every demo role has an account using `<roleId>@demo.local` (for example `accountant@demo.local`) with the same demo-only password.

### Two-factor authentication

Two-factor authentication (TOTP: RFC 6238, SHA-1, 6 digits, 30-second steps, one step of clock drift either way) is mandatory for the sensitive roles: CEO (`ceo`), General Manager (`gm`), Accountant (`accountant`), HR Manager (`hrManager`), System Administrator (`systemAdmin`) and Procurement Manager (`procurementManager`). The list lives in one place, `SENSITIVE_TWO_FACTOR_ROLES` in `src/features/security/twoFactorPolicy.ts`.

- **First sign-in of a sensitive role:** after the password, the app shows a set-up screen with a QR code and key. Add it to an authenticator app, enter the 6-digit code, then save the eight recovery codes. They are shown once, and each works once.
- **Later sign-ins:** enter the current code from the app, or a recovery code.
- **Other roles:** they sign in with the password only, and can turn 2FA on (and off) from **Profile** in the user menu. Sensitive roles cannot turn it off.
- **Lost phone:** the System Administrator resets the user's 2FA in **Settings › Security**, which also shows who is enrolled. The reset is audit-logged, and the user sets up 2FA again at the next sign-in.
- **Demo:** with the mock API every demo account enrols with the known secret `APEXAORADEMOTWOFACTORSECRETAAAAA`. The set-up screen shows the current code in a box marked as demo only. That box appears only with the mock API or in development. Browser tests compute the code from this secret (`e2e/signIn.ts`). Two-factor state is kept in `localStorage` (`hh.mock.2fa.v3`); clear it to see the set-up screen again.
- **Switching roles:** the user menu still switches between roles that don't need 2FA. Switching to a sensitive role signs you out, so you sign in as that role.

A backend must generate a random secret per user, store it encrypted, and hash the recovery codes. The screens only call the API (`/auth/login`, `/auth/2fa/enrol`, `/auth/2fa/verify` and `/security/2fa/*`).

## Permissions

Who may call each API operation is defined once, in `src/lib/accessPolicy.ts`. The mock API applies it to every request in `src/mocks/createHandlers.ts` and answers 403 otherwise. Unlisted writes are refused. `docs/permissions-matrix.md` (role × endpoint) is generated from it for the backend team with `npm run docs:permissions`, and a unit test fails if the two differ. Record-level rules, such as "nobody approves their own request", live in the engines.

Formal performance evaluation is hidden until Apexaora approves it in writing. Set `VITE_FEATURE_PERFORMANCE_EVALUATION=true` to show it.

**Settings › Features** switches whole features on and off; while one is off its screens are hidden and the API refuses its calls (409 `features.off`). Besides the features the approved requirements keep off, **Digital marketing** (content calendar, design requests, website & SEO) is off by default because a contractor's marketing needs only campaigns, lead generation, analytics and the ad accounts. The backend needs the same `digitalMarketing` id in its feature list.

## Legacy data migration

**Settings › Data import** is for the System Administrator only. It imports customers, suppliers, inventory, employees, projects, opening balances and open invoices (receivables). Each kind has a CSV or Excel template. You upload a `.csv` or `.xlsx` file (the first sheet is read), map its columns, and preview it. The preview runs a dry run with dedupe and shows a reason for every rejected row. You can download the rejects as a CSV report. Applying uses the preview the API saved, and each preview applies only once (`src/features/migration`, `src/mocks/legacyImportStore.ts`).

- **Projects and invoices:** they are only created. A code or number that already exists, or that repeats in the file, is rejected. An imported open invoice posts nothing to the ledger, because its balance is part of the opening receivables.
- **Opening balances:** the file needs one line per posting account and a single as-of date, and its debits must equal its credits. Applying does not post: it sends the balances to the Accountant. The Accountant approves them on **Journal Entries**, and only then does `postOpeningBalances` post one opening journal entry. The uploader cannot approve their own upload. The import is refused if the period is closed, or if an opening entry already exists. That means a migrated opening entry, or any opening entry on the same date. The seeded demo opening entry is dated 2025-01-01.

## Customer portal

Customers sign, pay and accept handover on public pages outside the staff app: `/sign/$token`, `/pay/$token` and `/handover/$token`. They have no sidebar and no login, and they make no staff API calls. The token in the link is the only access. Staff send links from **Contracts** (signing and payment) and **Final Handover**. The link goes by SMS for individual clients and by email for companies.

With the in-browser mock API, a link you send exists only in that browser tab. Use **Open as customer** in the sent-link dialog, or these demo links, which work in any tab:

- `/sign/demo-sign`
- `/pay/demo-pay`
- `/handover/demo-handover`

The flow follows these rules:

- **Signing pages:** one signing link covers the quotation and the contract, and the customer signs every page of both (8 pages).
- **Completing:** the contract becomes "signed" only after the customer taps **Complete signing**. Until then it stays "Signature pending", even if the link is revoked or expires.
- **Payment link:** only completing releases the payment link for the first installment.
- **Creating the project:** **Convert to Project** stays disabled until the first payment is verified.

Details:

- **SMS code:** signing links ask for one by default. With the mock API, no SMS is sent and the code is shown on the page.
- **Revoking:** staff can revoke a link from the contract.
- **Verbal acceptance:** logging it records progress only; it is not a signature.
- **Payments:** they go through the `PaymentProvider` interface in `src/features/portal/paymentProvider.ts`. The mock provider charges a test card: the one ending 4242 is approved, the one ending 0002 is declined. It then delivers a webhook that is idempotent by event id and checks the amount and reference.
- **End-to-end test:** `e2e/portal.spec.ts` runs the whole journey.

## Scripts

| Script                       | What it does                                       |
| ---------------------------- | -------------------------------------------------- |
| `npm run dev`                | Starts the development server                      |
| `npm run build`              | Builds for production into `dist`                  |
| `npm run preview`            | Serves the production build                        |
| `npm run typecheck`          | Checks types across the app and the tooling config |
| `npm run lint`               | Runs ESLint                                        |
| `npm run format`             | Formats the code with Prettier                     |
| `npm run check:i18n`         | Compares `ar` and `en`, and finds hardcoded text   |
| `npm run check:test-imports` | Fails if a test imports app source at runtime      |
| `npm run knip`               | Finds unused files, exports and dependencies       |
| `npm run docs:permissions`   | Regenerates `docs/permissions-matrix.md`           |
| `npm test`                   | Runs the unit tests                                |
| `npm run test:coverage`      | Runs the unit tests with a coverage report         |
| `npm run test:e2e`           | Runs the Playwright tests                          |

A pre-commit hook runs ESLint, Prettier and `check:i18n` on staged files.

## Testing

- **Unit tests:** `npm test` runs Vitest for calculations, the API layer, shared components and hooks.
- **Browser tests:** `npm run test:e2e` runs the Playwright specs in `e2e/` against a dev server on port 5199. Sensitive roles sign in with two-factor authentication through `e2e/signIn.ts`.
- **Before committing:** run `npm run typecheck`, `npm run lint`, `npm run check:i18n`, `npm test` and `npm run test:e2e`.
- **Waiting in tests:** tests wait on what the page shows (Playwright `expect` assertions), never on fixed delays.
- **Reading records:** tests read records from the page or the query cache, never by importing app source. `npm run check:test-imports` enforces this.

## Project structure

```text
src/
├── components/
│   ├── layout/      App shell: sidebar, top bar, command palette
│   └── ui/          Shared building blocks: DataTable, Dialog, FormDialog, AmountInput
├── data/            Mock records and reference data
├── features/        One folder per module
│   ├── handoff/     Sales workflow engine
│   ├── operations/  Delivery workflow engine
│   ├── backoffice/  Finance, HR and service engine, plus company metrics
│   └── <module>/    routes/, components/ and api.ts for each screen group
├── hooks/           Shared hooks: permissions, data scope, table columns
├── lib/             Router, i18n, formatting, permissions, table setup
│   └── locales/     en.ts and ar.ts
├── store/           Redux slices
├── types/           Domain types
└── utils/           Pure helpers: periods, amounts, finance, stock
```

## Conventions

- **Text:** put every visible string in `src/lib/locales/en.ts` and `ar.ts`. `check:i18n` fails on anything else.
- **Numbers, dates and money:** use `useFormat`. Do not call `toLocaleString` directly.
- **Direction:** use logical classes such as `ms-2`, `ps-3` and `text-start`, never `ml-2` or `text-left`.
- **Colours:** use the tokens in `src/index.css`, including `--color-chart-*` for charts, so they work in both themes.
- **Brand colours:** from the Apexaora logo: royal purple `#59177A` and royal blue `#0A50AC` (the infinity loop), gold `#E9BC68` (CONTRACTING and the arc) and silver (the wordmark). Use `bg-primary` with `text-primary-fg` for purple fills such as primary buttons (white text). Use `text-accent`, `border-accent` and `ring-accent` for brand-coloured text, links and borders: deep purple in light mode, gold in dark mode. `--color-highlight` is the brand colour that stays visible on the current surface (purple on light, gold on dark): focus rings, progress, tabs and the active nav marker. The light-mode sidebar is a deep violet panel with gold marks. Use gold sparingly.
- **Logo files:** `src/assets/brand` (`logo-full`, `logo-stacked`, `logo-mark`, `letterhead-*`) and the icons in `public/` were made from the supplied logo PNG. A vector version (SVG) can replace them under the same names.
- **Product name:** use `APP_NAME` from `src/config/brand.ts`, never a literal.
- **Money fields:** use `AmountInput`, not `type="number"`.
- **Tables:** use `DataTable` with columns from `useColumnKit`. Keep the `columns` array stable with `useMemo`.
- **Periods:** use `periodsFor` from `src/utils/periods.ts` for any current or previous comparison.
- **Calculations:** keep them as pure functions with unit tests, such as `src/features/dashboard/calculations.ts`.
- **Permissions:** check actions with `usePermission`, and give disabled buttons a `disabledReason`.

Known workarounds and planned clean-up are in [TECH_DEBT.md](TECH_DEBT.md).

## Frontend mock automation

The mock layer computes task escalations, installment reminders, AMC/warranty expiry alerts and minimum-stock draft purchase requests when relevant data is read or changed. It does not send real messages or run while the app is closed. Production scheduling, reliable retries, recipient delivery and durable follow-up logs require a backend scheduler/queue.

### Proposal rules in the mock engines

| Rule                                                                                                                                    | Where it is enforced                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| QC approval by the Technical Manager before completion and the handover link; a changed test result needs a new review                  | `operations/engine.ts` (`reviewQc`, `setCheckItem`), `portal/engine.ts` |
| Progress counts only after the Project Manager approves a report (percent and executed BOQ quantity)                                    | `operations/engine.ts` (`setAreaProgress`, `reviewProgress`)            |
| Accounts reviews a quotation's payment schedule before the GM approves it                                                               | `handoff/engine.ts` (`reviewPaymentSchedule`, `approveQuotation`)       |
| Variations: GM approval for a financial change; schedule changes go GM → Accounts → Sales → documented customer approval; versions kept | `operations/engine.ts`, `config/variationApprovers.ts`                  |
| Duplicate customers by normalised phone/email; link instead of duplicating; Sales Manager override with an audited reason               | `handoff/engine.ts` (`captureLead`)                                     |
| Project type (construction, fit-out, infrastructure) limits the trades on the lead unless `allowMixedProjects` is on (Settings)         | `handoff/engine.ts`, `config/projectTypes.ts`                           |
| Direct-to-site deliveries skip the store; the site team confirms receipt and the cost posts to the project                              | `operations/engine.ts` (`confirmSiteReceipt`)                           |
| Record codes in the proposal's format (`CUS-001`, `OP-2026-001`, `CTR-001`…), one sequence per record type                              | `data/settings.ts` (`nextCode`)                                         |
| Response SLA in business hours (Critical 1 h, High 4 h, Medium/Low 1 business day), configurable in Settings                            | `backoffice/engine.ts`, `utils/businessTime.ts`                         |

The tests for these rules are in `src/features/proposalRules.test.ts`.

### Record codes

Every record code comes from one helper, `nextCode(sequence)` in `src/data/settings.ts`. Each record type has a sequence with a prefix, a number width and, for some, a year. **Settings › Numbering** lists them and edits the prefixes. Seeded and new records draw from the same sequences, so a number is never issued twice.

- **Plain sequences:** `PREFIX-NNN`, for example customer `CUS-001`, survey `SV-001`, BOQ `BOQ-001`, quotation `QT-001`, contract `CTR-001`, payment `PAY-001`, ticket `TKT-001`, campaign `MKT-004`, material request `MR-005`, purchase order `PO-018`, stock issue `ISS-010`, task `TASK-021`, employee `EMP-014`, leave request `LR-008` and handover certificate `HC-001`. Suppliers use two digits (`SUP-06`).
- **Yearly sequences:** `PREFIX-YYYY-NNN`, for opportunities (`OP-2026-001`), projects (`PRJ-2026-001`) and accounting documents, which are numbered per financial year: invoices `INV-2026-001`, credit notes `CN-…`, debit notes `DN-…`, supplier bills `AP-…`, and journal entries `JV-…` (manual) and `AJ-…` (automatic). A journal entry takes the year of its date.
- **Case study:** the proposal's case study (`src/mocks/caseStudy.ts`) keeps its own codes (`CUS-001`, `OP-2026-001`, `PO-018`…). They are listed in `caseStudyCodes`, every other record skips them, and the case study issues each one with `withCodes` when it creates the record.
- **Employees:** the code (`EMP-014`) is what people see; the internal id (`emp-14`) does not change.

## Accounting

Double-entry books under `/finance` (Accountant writes; CEO and GM read; no other role sees them):

| Screen                                                                         | Route                          |
| ------------------------------------------------------------------------------ | ------------------------------ |
| Chart of accounts (tree, deactivate instead of delete once used)               | `/finance/chart-of-accounts`   |
| Journal entries and period close (draft → posted, correction by reversal only) | `/finance/journal`             |
| General ledger with running balance and drill-down to entry and source         | `/finance/ledger`              |
| Trial balance                                                                  | `/finance/trial-balance`       |
| Balance sheet, profit & loss, project profitability, revenue policy            | `/finance/balance-sheet`       |
| Bank reconciliation (CSV import with column mapping, auto/manual match)        | `/finance/bank-reconciliation` |
| VAT return (UAE 5%) and company TRN                                            | `/finance/vat`                 |
| Fixed assets and monthly straight-line depreciation (once per asset per month) | `/finance/fixed-assets`        |

Invoices, verified payments, supplier bills and payments, petty cash, payroll, stock issues, PM-approved labour
hours (`/projects/labour`) and revenue recognition post automatically (`src/features/accounting/engine.ts`, tests in `accounting.test.ts` and
`e2e/accounting.spec.ts`). Assumptions to confirm are listed in [TECH_DEBT.md](TECH_DEBT.md#accounting).

## Contracting

Under **Contracting** (`src/features/contracting/`, endpoints in the `contracting` block of `src/lib/accessPolicy.ts`):

| Screen                                                                                                                                                       | Route                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Payment certificates (IPCs): measured against the BOQ, retention and advance recovery, submitted to the consultant, certified or returned, then invoiced     | `/contracting/certificates`   |
| Subcontractors: the register (trade licence, insurance), agreements per project and their monthly certificates, approved by the Technical Manager and billed | `/contracting/subcontractors` |
| Letters of guarantee: bid bond, performance, advance payment and retention; extended, released, claimed or cancelled                                         | `/contracting/guarantees`     |

- **Certificates:** a new certificate starts from the approved site progress. The defaults are 10% retention and an advance recovery that recovers the whole advance by completion. What the consultant cuts is claimed again on the next certificate. Whoever prepared or changed a certificate does not record the consultant's decision on it.
- **Invoicing a certificate:** Accounts invoices the certified amount against the project's payment schedule. It goes on the first open installment, never the advance, which is invoiced on its own. If that installment has less left, the rest goes on the next one as a second invoice. What a rejected or voided invoice billed may be invoiced again. In the demo data, running projects have only their advance invoiced; their work is billed through certificates.

## Site operations

Under **Site Operations** (`src/features/site/`, endpoints in the `site` block of `src/lib/accessPolicy.ts`), for the Technical Manager, Project Manager, Site Engineer and Site Foreman:

| Screen                                                                                                          | Route                 |
| --------------------------------------------------------------------------------------------------------------- | --------------------- |
| Equipment and plant: allocated to a site, returned, sent for maintenance, off-hired or retired                  | `/site/equipment`     |
| Daily site reports: manpower, equipment, weather and work done, submitted and approved or returned              | `/site/daily-reports` |
| HSE: incidents and their investigation, toolbox talks, and work permits (hot work, work at height, excavation…) | `/site/hse`           |
| Inspection requests (work and material) and non-conformance reports (NCRs)                                      | `/site/inspections`   |

## Adding a module

1. Create `src/features/<module>/` with `routes/` for screens and `api.ts` for hooks.
2. Add the module's types to `src/types/` and its mock records to `src/data/`.
3. Register each screen in `src/lib/router.tsx`.
4. Add the menu entries to `src/data/navigation.ts`, including the roles that can see them.
5. Add the module's permissions to `src/lib/permissions.ts`.
6. Add every string to both locale files.
7. Build each screen from `PageHeader`, `DataTable` and `FormDialog`, inside the shared `page` container from `src/lib/layout.ts`.
8. Add unit tests for any calculation, then run `npm run typecheck`, `npm run lint`, `npm run check:i18n` and `npm test`.
