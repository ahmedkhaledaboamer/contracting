# Technical debt and workarounds

Every workaround in the project is listed here with why it exists and how to remove it.

Reviewed on 2026-12-11. The backend (the `backend` repository) now exists and holds every rule below marked **mock only**; the
frontend still runs on the in-browser mocks, so those entries stay true for the demo and end when the two are connected.

## Dependencies

### `eslint-plugin-jsx-a11y` is forced onto ESLint 10

- **Where:** `overrides` in `package.json`.
- **Why:** version 6.10.2 declares ESLint up to 9 as its peer, while the project runs ESLint 10. The plugin runs correctly on 10.
- **Remove when:** the plugin declares ESLint 10 support.

### TypeScript stays on 6.0

- **Where:** `typescript` in `package.json`.
- **Why:** `typescript-eslint` 8.72 requires TypeScript below 6.1, so TypeScript 7 cannot be used yet.
- **Remove when:** `typescript-eslint` supports TypeScript 7.

### `npm audit` reports moderate issues in development tools

- **Where:** `minimatch`, pulled in by ESLint and `typescript-eslint`. All 12 reported packages trace back to it.
- **Impact:** development only. `npm audit --omit=dev` reports 0 vulnerabilities.
- **Why not fixed:** the fix `npm audit` offers downgrades ESLint to 9 and `typescript-eslint` to 8.36.
- **Remove when:** ESLint ships a release with a patched `minimatch`.

## Lint

### `currentTime()` in `src/lib/dates.ts`

- **Why:** screens read the clock during render for relative figures such as "overdue". The React Compiler lint rule `react-hooks/purity` rejects a direct `Date.now()` in render, and this helper avoids that rule rather than removing the time read.
- **Impact:** a figure can be slightly out of date until the next render, which is acceptable for these screens.
- **Fix:** if the app adopts the React Compiler, pass the time in from a shared clock hook.

## Data accuracy

### Comparisons use today's status

- **Where:** `src/features/dashboard/calculations.ts`, for department trends and the open and delayed project counts.
- **Why:** records store only their current status, not a history. A past figure is today's status of the records that existed then, so it is an estimate.
- **Fix:** have the backend keep status history or daily snapshots.

### Comparison needs earlier records

- **Where:** Management Dashboard, year to date and 12 months.
- **Impact:** the mock records cover about one year, so these ranges often have nothing to compare against and show no change.

## Clean-up

### Large files

`HrPages`, `FinancePages`, `ServicePages`, `TechnicalPages` and `backoffice/engine` hold many screens or rules each. Split one when work touches it.

### `react-hooks/exhaustive-deps` suppressions

- **Reviewed 2026-12-11 (T-54):** 48, all but two on table columns whose action buttons read the dialogs' latest state. Five left out a code looked up from a list, so it could show "—" until something else redrew the table; they now name it. The others are deliberate: adding the action functions would rebuild every column on each render.
- **Rule:** a new suppression names in its comment what it leaves out; a value **shown** in a cell is never left out.

### Possibly unused translation keys

- **Why not removed:** many keys are built at runtime, such as `status.${value}` and `hr.ev.k${i}`, so a search cannot prove a key is unused.
- **Examples to check:** `pipeline.handoverOnlyWon`, `clients.exported`, `client360.activityLogged`, `boq.needsApproval`, `projects.heat.free2`.

### Unused exported types

`knip` reports exported types that are only used in their own file. They are kept as part of the domain model.

## Data layer

### Automatic alerts (mock only)

The mock works them out when the notifications are read. The backend does it on a schedule, in business time, and sends the emails (quiet hours and daily summary included).

### Business hours use the browser's time zone (mock only)

- **Where:** `src/utils/businessTime.ts`. Weekends and the public holidays of Settings › Service are skipped.
- The backend counts in the company's time zone.

### One demo user per role (mock only)

Delegation while someone is away is in place (Settings › Users › Delegations, ROL-04); in the demo each role is one person, so a delegate is another role's demo user.

### Notifications are raised inside the engines (mock only)

The engines dispatch `pushNotification` to Redux so the demo reacts at once. The backend stores notifications and who read them; the bell asks every five minutes.

### MSW worker refresh errors are ignored

- **Where:** `src/mocks/browser.ts`.
- **Why:** MSW 3 calls `registration.update()` without catching it, so a failed refresh of the mock worker shows up as an unhandled rejection. The worker that is already running keeps answering requests.
- **Remove when:** MSW handles the rejection, or mocks are switched off.

### Site Technician is not in the client's list of 12 roles

- **Where:** one block at the end of the role list in `src/lib/permissions.ts`, plus `'technician'` in `RoleId`.
- **If the client rejects it:** delete that block and the `RoleId` member.

## Accounting

### Posting the books (mock only)

The mock derives automatic postings on every read and keeps the books in the tab. The backend posts the document and its entry in one database transaction, with the period locks, numbering and audit trail.

### Accounting assumptions to confirm with the accountant

- The company is UAE only and AED is the functional currency; customer documents are in AED (confirmed by the client
  on 2026-11-16). Supplier documents may be in another currency (`src/types/fx.ts`).
- Revenue recognition follows the setting on Financial Statements (default: approved progress × contract value).
  Each run posts only the change since the last one, dated the day it runs.
- Supplier bills are treated as VAT-inclusive at 5%. Output VAT on an invoice at any rate other than the 5%
  standard rate is posted to "Other taxes – to be confirmed" and kept out of the UAE VAT return.
- Approved labour cost moves from salaries into the project's cost of sales (`labor` entries).
- Invoices marked paid without a payment record (older AMC billing) are booked as a receipt on the due date.
- A document dated in a closed period is posted on the first day of the next open period (`movedFrom` keeps the
  original date).
- The System Administrator has no write access to the books.

## Customer portal (mock only)

The backend stores links, signatures and payment events, hashes the codes and records the signer's address. What follows describes the demo.

### Sent links work only in the tab that created them

- **Where:** the mock API keeps its data in the browser tab's memory. A link created by **Send link** is unknown in another tab or on another device. Reloading also loses signing progress.
- **Workaround:** **Open as customer** opens the page in the same tab, and `src/mocks/demoLinks.ts` re-creates three fixed demo links on every load.
- **Close when:** the backend stores links and signatures.

### The payment gateway is simulated

- **Where:** `createMockPaymentProvider` in `src/features/portal/paymentProvider.ts`. It "charges" a test card and delivers the webhook in-process after about 1.4 seconds.
- **For a real gateway:**
  - Add a `PaymentProvider` implementation that redirects to the gateway's hosted checkout.
  - Verify the webhook signature in `handleWebhook`.
  - Keep processed event ids and checkouts in the database.
  - The engine and pages need no change.
- **Note:** a payment the gateway confirms is recorded as verified by `system:gateway` without a Finance step. Confirm with Finance that this is acceptable.

### SMS codes are not sent

- **Where:** `sendOtp` in `src/features/portal/engine.ts` stores the code on the link. The mock returns it as `demoCode` so the demo can be completed.
- **Fix:** send the code through an SMS provider, store only a hash, and never return it.

### Signature origin is a placeholder

- **Where:** `ContractPage.origin`. The mock records the browser's user agent only.
- **Fix:** the backend fills in the IP address and any device details from the request.

### Customer pages share the browser with the staff app

- **Where:** both run in the same single-page app. Internal routes require a staff session (`requireSession`), so a customer reaches only the login page. The customer pages never link there, use an API client that sends no staff token, and read only token-scoped endpoints.
- **Status:** covered by the login added in 258fa82. Kept here because the two still share one bundle.

# AI backend boundary

The current call summarization and predictive alerts are frontend-only demonstrations backed by a deterministic `AiProvider` mock. Production AI must run in the backend. API keys and model credentials must remain on the server, never in browser code or client environment variables. The future backend adapter must execute read-only queries, filter all context and source records by the signed-in user's permissions before sending them to a model, and re-check authorization before returning answers or links. Staff approval/rejection decisions must be persisted in the server audit log. AI must never mutate ERP data or create service tickets without the existing explicit human approval step.

# HR, security and migration backend boundaries

- **WPS/SIF:** the payroll export is only a labelled preview. Confirm the exact file layout, identifiers, validation rules and submission process with the selected bank and MOHRE before production use. Generate and sign the real file on the server from an approved payroll run; do not claim compliance from the current mock.
- **TOTP:** the current QR secret, code check, recovery codes and enforcement setting are browser-only demonstrations. Production secrets must be generated, encrypted and verified in the backend. Store recovery-code hashes only, enforce rate limits and replay protection, and require the backend to apply role-based 2FA policy before issuing a session.
- **Legacy imports:** CSV parsing and application currently run in memory. Production imports need server-side permission checks, file/type/size and malware validation, durable staging, transactional or resumable batches, duplicate matching rules approved by the data owner, an immutable error report and a complete audit trail. Only System Administrators currently receive the UI permission because migration is a technical, cross-department operation rather than financial approval; the server must enforce that decision independently.
- **Sensitive actions:** payroll approval/posting, attendance deduction approval, leave decisions, 2FA changes and data imports must be authorized and audit-logged on the server. Hiding controls in the frontend is not an authorization boundary.
