import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SaveIcon, SearchIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { PercentInput, QuantityInput } from '../../../components/ui/NumberInput';
import type { CreditControlSettings, FinanceSettings } from '../../../config/settingsDefaults';
import type { Sequence } from '../../../data/settings';
import { useSettings } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { amcPolicies, revenuePolicies, type AmcPolicy, type RevenuePolicy } from '../../../types/accounting';
import { paymentMethods } from '../../../types/backoffice';
import { accountingRepository } from '../../accounting/repository';
import { useAccountingSettings, useCanReadBooks } from '../../accounting/api';
import { ExchangeRatesCard } from '../components/ExchangeRatesCard';
import { RETENTION_MAX_YEARS, RETENTION_MIN_YEARS, retainedUntil, retentionError } from '../../finance/retention';
import { currentTime } from '../../../lib/dates';
import { businessDay } from '../../../utils/periods';
import { insightsRepository, type SettingsBundle } from '../../insights/repository';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';
import { financeError, previewCode } from '../opsRules';
import { agingBuckets, type AgingBucket } from '../../finance/aging';
import { useCompanyProfile } from '../useCompanyProfile';

const treatments = ['standard', 'zeroRated', 'exempt', 'outOfScope'] as const;

/** Settings › Finance & tax: VAT, document numbering, revenue policy, payment methods and invoice terms. */
export default function FinanceSection() {
  const { t } = useTranslation();
  const settings = useSettings();
  const { role } = usePermission();
  const canEdit = mayCall(role, 'insights', 'setFinanceSettings', false);
  return (
    <div className="space-y-6">
      {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.finance')} />}
      <VatCard />
      <PaymentsCard key={JSON.stringify(settings.finance)} settings={settings} canEdit={canEdit} />
      <AlertEmailsCard
        key={settings.finance.alertEmails.join()}
        emails={settings.finance.alertEmails}
        canEdit={canEdit}
      />
      <RevenuePolicyCard />
      <ExchangeRatesCard />
      <RetentionCard key={settings.finance.retentionYears} years={settings.finance.retentionYears} canEdit={canEdit} />
      <CreditControlSettingsCard
        key={JSON.stringify(settings.finance.creditControl)}
        saved={settings.finance.creditControl}
        canEdit={canEdit}
      />
      <NumberingCard sequences={settings.sequences} />
    </div>
  );
}

function VatCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { taxRates } = useSettings();
  const profile = useCompanyProfile();
  const month = new Date(2026, Math.max(0, profile.fiscalYearStartMonth - 1), 1);
  return (
    <SettingsCard
      title={t('settings.finance.vat.title')}
      description={t('settings.finance.vat.description')}
      actions={
        <Badge tone="info" dot>
          {t('settings.finance.vat.fixed')}
        </Badge>
      }
    >
      <div className="space-y-4">
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-fg-subtle">{t('settings.finance.vat.rate')}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {f.number(taxRates.find((r) => r.country === 'AE')?.rate ?? 5)}%
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">{t('settings.finance.vat.trn')}</dt>
            <dd className="font-mono text-lg" dir="ltr">
              {profile.trn || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">{t('settings.finance.fiscalYear')}</dt>
            <dd className="text-lg font-semibold">{f.dateWith(month, { month: 'long' })}</dd>
          </div>
        </dl>
        <p className="text-xs text-fg-subtle">{t('settings.finance.vat.fromProfile')}</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {treatments.map((x) => (
            <li key={x} className="rounded-xl border border-line px-4 py-3">
              <p className="flex items-center justify-between gap-2 text-sm font-medium">
                {t(`vat.treatments.${x}`)}
                <span className="text-xs tabular-nums text-fg-muted">{t(`vat.rates.${x}`)}</span>
              </p>
              <p className="mt-1 text-xs text-fg-muted">{t(`vat.hints.${x}`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </SettingsCard>
  );
}

function PaymentsCard({ settings, canEdit }: { settings: SettingsBundle; canEdit: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(insightsRepository.setFinanceSettings);
  const saved = settings.finance;
  const [methods, setMethods] = useState(saved.paymentMethods);
  const [accounts, setAccounts] = useState(saved.receiptAccountIds);
  const [dueDays, setDueDays] = useState(String(saved.invoiceDueDays));
  const input: Partial<FinanceSettings> = {
    paymentMethods: methods,
    receiptAccountIds: accounts,
    invoiceDueDays: Number(dueDays)
  };
  const error = dueDays === '' ? 'settings.finance.err.dueDays' : financeError(input);
  const changed =
    JSON.stringify(input) !==
    JSON.stringify({
      paymentMethods: saved.paymentMethods,
      receiptAccountIds: saved.receiptAccountIds,
      invoiceDueDays: saved.invoiceDueDays
    });

  return (
    <SettingsCard
      title={t('settings.finance.payments.title')}
      description={t('settings.finance.payments.description')}
      actions={
        canEdit && (
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
            onClick={() =>
              save.mutate(input, {
                onSuccess: () => toast.success(t('common.updated')),
                onError: (e) => toast.error(errorText(t, e))
              })
            }
          >
            {t('common.save')}
          </Button>
        )
      }
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <fieldset className="space-y-2">
          <legend className="mb-1 text-[13px] font-medium text-fg">{t('settings.finance.payments.methods')}</legend>
          {paymentMethods.map((m) => (
            <label key={m} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                disabled={!canEdit}
                checked={methods[m]}
                onChange={(e) => setMethods((x) => ({ ...x, [m]: e.target.checked }))}
              />
              <span>
                {t(`settings.finance.payments.method.${m}`)}
                <span className="block text-xs text-fg-subtle">{t(`settings.finance.payments.methodHint.${m}`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-[13px] font-medium text-fg">{t('settings.finance.payments.accounts')}</legend>
          {settings.cashAccounts.map((a) => (
            <label key={a.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                disabled={!canEdit}
                checked={accounts.includes(a.id)}
                onChange={(e) => setAccounts((x) => (e.target.checked ? [...x, a.id] : x.filter((id) => id !== a.id)))}
              />
              <span className="font-mono text-xs text-fg-subtle">{a.code}</span>
              {f.l(a.name)}
            </label>
          ))}
          <p className="text-xs text-fg-subtle">{t('settings.finance.payments.accountsHint')}</p>
        </fieldset>
        <Field
          label={t('settings.finance.payments.dueDays')}
          htmlFor="invoice-due-days"
          hint={t('settings.finance.payments.dueDaysHint')}
        >
          <QuantityInput
            id="invoice-due-days"
            min={0}
            max={180}
            disabled={!canEdit}
            value={dueDays}
            onChange={setDueDays}
            className="w-24"
          />
        </Field>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-xs text-danger">
          {t(error)}
        </p>
      )}
    </SettingsCard>
  );
}

/** Who is emailed every notification about the accounts, besides seeing it in the app. The backend sends them. */
function AlertEmailsCard({ emails: saved, canEdit }: { emails: string[]; canEdit: boolean }) {
  const { t } = useTranslation();
  const save = useCommand(insightsRepository.setFinanceSettings);
  const [text, setText] = useState(saved.join('\n'));
  const emails = [
    ...new Set(
      text
        .toLowerCase()
        .split(/[\s,;]+/)
        .filter(Boolean)
    )
  ];
  const error = financeError({ alertEmails: emails });
  return (
    <SettingsCard
      title={t('settings.finance.alertEmails.title')}
      description={t('settings.finance.alertEmails.description')}
      actions={
        canEdit && (
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={error ? t(error) : emails.join() !== saved.join() ? undefined : t('settings.noChanges')}
            onClick={() =>
              save.mutate(
                { alertEmails: emails },
                {
                  onSuccess: () => toast.success(t('common.updated')),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('common.save')}
          </Button>
        )
      }
    >
      <Field
        label={t('settings.finance.alertEmails.label')}
        htmlFor="alert-emails"
        hint={t('settings.finance.alertEmails.hint')}
        error={error ? t(error) : undefined}
      >
        <Textarea
          id="alert-emails"
          dir="ltr"
          rows={3}
          value={text}
          disabled={!canEdit}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
    </SettingsCard>
  );
}

/** UAE-07: how long financial and tax records are kept; the backend refuses to delete one inside the period. */
function RetentionCard({ years: saved, canEdit }: { years: number; canEdit: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(insightsRepository.setFinanceSettings);
  const [years, setYears] = useState(String(saved));
  const [today] = useState(() => businessDay(currentTime()));
  const value = Number(years);
  const error = years === '' ? 'settings.finance.err.retention' : retentionError(value);
  return (
    <SettingsCard
      title={t('settings.finance.records.title')}
      description={t('settings.finance.records.description')}
      actions={
        canEdit && (
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={error ? t(error) : value !== saved ? undefined : t('settings.noChanges')}
            onClick={() =>
              save.mutate(
                { retentionYears: value },
                {
                  onSuccess: () => toast.success(t('common.updated')),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('common.save')}
          </Button>
        )
      }
    >
      <div className="flex flex-wrap items-end gap-6">
        <Field
          label={t('settings.finance.records.years')}
          htmlFor="retention-years"
          hint={t('settings.finance.records.yearsHint', { min: RETENTION_MIN_YEARS, max: RETENTION_MAX_YEARS })}
        >
          <QuantityInput
            id="retention-years"
            min={RETENTION_MIN_YEARS}
            max={RETENTION_MAX_YEARS}
            disabled={!canEdit}
            value={years}
            onChange={setYears}
            className="w-24"
          />
        </Field>
        {!error && (
          <p className="pb-1 text-sm text-fg-muted">
            {t('settings.finance.records.preview', {
              year: today.slice(0, 4),
              date: f.date(retainedUntil(today, value))
            })}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-xs text-danger">
          {t(error, { min: RETENTION_MIN_YEARS, max: RETENTION_MAX_YEARS })}
        </p>
      )}
      <p className="mt-3 text-xs text-fg-subtle">{t('settings.finance.records.covers')}</p>
    </SettingsCard>
  );
}

/** ACC-07: when a customer goes on credit hold by itself, and the doubtful-debt provision rates; all off by default. */
function CreditControlSettingsCard({ saved, canEdit }: { saved: CreditControlSettings; canEdit: boolean }) {
  const { t } = useTranslation();
  const save = useCommand(insightsRepository.setFinanceSettings);
  const [days, setDays] = useState(String(saved.holdOverdueDays));
  const [overLimit, setOverLimit] = useState(saved.holdOverLimit);
  const [rates, setRates] = useState(
    Object.fromEntries(agingBuckets.map((b) => [b, String(saved.eclRates[b])])) as Record<AgingBucket, string>
  );
  const next: CreditControlSettings = {
    holdOverdueDays: Number(days),
    holdOverLimit: overLimit,
    eclRates: Object.fromEntries(agingBuckets.map((b) => [b, Number(rates[b])])) as CreditControlSettings['eclRates']
  };
  const blank = days === '' || agingBuckets.some((b) => rates[b] === '');
  const error = blank ? 'settings.finance.err.creditControl' : financeError({ creditControl: next });
  const changed = JSON.stringify(next) !== JSON.stringify(saved);
  return (
    <SettingsCard
      title={t('settings.finance.credit.title')}
      description={t('settings.finance.credit.description')}
      actions={
        canEdit && (
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
            onClick={() =>
              save.mutate(
                { creditControl: next },
                {
                  onSuccess: () => toast.success(t('common.updated')),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('common.save')}
          </Button>
        )
      }
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <Field
          label={t('settings.finance.credit.holdOverdueDays')}
          htmlFor="credit-hold-days"
          hint={t('settings.finance.credit.holdOverdueDaysHint')}
        >
          <QuantityInput
            id="credit-hold-days"
            min={0}
            max={365}
            disabled={!canEdit}
            value={days}
            onChange={setDays}
            className="w-24"
          />
        </Field>
        <label className="flex items-start gap-2 text-sm lg:col-span-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            disabled={!canEdit}
            checked={overLimit}
            onChange={(e) => setOverLimit(e.target.checked)}
          />
          {t('settings.finance.credit.holdOverLimit')}
        </label>
      </div>
      <fieldset className="mt-4">
        <legend className="mb-2 text-[13px] font-medium text-fg">{t('settings.finance.credit.rates')}</legend>
        <div className="flex flex-wrap gap-4">
          {agingBuckets.map((b) => (
            <Field key={b} label={t(`finance.ar.${b}`)} htmlFor={`ecl-rate-${b}`}>
              <PercentInput
                id={`ecl-rate-${b}`}
                min={0}
                max={100}
                disabled={!canEdit}
                value={rates[b]}
                onChange={(v) => setRates((x) => ({ ...x, [b]: v }))}
                className="w-20"
              />
            </Field>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-3 text-xs text-danger">
          {t(error)}
        </p>
      )}
    </SettingsCard>
  );
}

function RevenuePolicyCard() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canRead = useCanReadBooks();
  const settings = useAccountingSettings();
  const save = useCommand(accountingRepository.updateSettings);
  const canSet = mayCall(role, 'accounting', 'updateSettings', false);
  return (
    <SettingsCard title={t('settings.finance.revenue.title')} description={t('acct.fs.policyNote')}>
      {canRead ? (
        <div className="max-w-md space-y-2">
          <Field label={t('acct.fs.policy')} htmlFor="revenue-policy">
            <Select
              id="revenue-policy"
              value={settings.data?.revenuePolicy ?? 'progress'}
              disabled={!canSet || save.isPending || !settings.data}
              onChange={(e) =>
                save.mutate(
                  { revenuePolicy: e.target.value as RevenuePolicy },
                  {
                    onSuccess: () => toast.success(t('acct.fs.policySaved')),
                    onError: (error) => toast.error(errorText(t, error))
                  }
                )
              }
            >
              {revenuePolicies.map((p) => (
                <option key={p} value={p}>
                  {t(`acct.fs.policies.${p}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('acct.fs.amcPolicy')} htmlFor="amc-policy" hint={t('acct.fs.amcPolicyNote')}>
            <Select
              id="amc-policy"
              value={settings.data?.amcPolicy ?? 'term'}
              disabled={!canSet || save.isPending || !settings.data}
              onChange={(e) =>
                save.mutate(
                  { amcPolicy: e.target.value as AmcPolicy },
                  {
                    onSuccess: () => toast.success(t('acct.fs.policySaved')),
                    onError: (error) => toast.error(errorText(t, error))
                  }
                )
              }
            >
              {amcPolicies.map((p) => (
                <option key={p} value={p}>
                  {t(`acct.fs.amcPolicies.${p}`)}
                </option>
              ))}
            </Select>
          </Field>
          {!canSet && <p className="text-xs text-fg-subtle">{t('settings.finance.revenue.whoSets')}</p>}
        </div>
      ) : (
        <ReadOnlyNotice reason={t('settings.finance.revenue.booksOnly')} />
      )}
    </SettingsCard>
  );
}

function NumberingCard({ sequences }: { sequences: Sequence[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const canEdit = mayCall(role, 'insights', 'setSequencePrefix', false);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? sequences.filter((s) => f.l(s.label).toLowerCase().includes(q) || s.prefix.toLowerCase().includes(q))
      : sequences;
  }, [sequences, query, f]);
  const head = 'h-9 whitespace-nowrap border-b border-line px-3 text-start text-xs font-medium text-fg-subtle';

  return (
    <SettingsCard
      title={t('settings.finance.numbering.title')}
      description={t('settings.finance.numbering.description')}
      actions={
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
          <Input
            aria-label={t('settings.finance.numbering.search')}
            placeholder={t('settings.finance.numbering.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 w-56 ps-8 text-[13px]"
          />
        </div>
      }
    >
      <div className="relative -m-5 overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr>
              <th scope="col" className={head}>
                {t('settings.finance.numbering.document')}
              </th>
              <th scope="col" className={head}>
                {t('settings.finance.numbering.prefix')}
              </th>
              <th scope="col" className={head}>
                {t('settings.finance.numbering.width')}
              </th>
              <th scope="col" className={head}>
                {t('settings.finance.numbering.yearly')}
              </th>
              <th scope="col" className={head}>
                {t('settings.finance.numbering.next')}
              </th>
              <th scope="col" className={head}>
                <span className="sr-only">{t('common.save')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <SequenceRow
                key={`${s.id}-${s.prefix}-${s.width}-${s.yearly}-${s.monthly}`}
                sequence={s}
                canEdit={canEdit}
              />
            ))}
          </tbody>
        </table>
      </div>
    </SettingsCard>
  );
}

function SequenceRow({ sequence, canEdit }: { sequence: Sequence; canEdit: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(insightsRepository.setSequencePrefix);
  const [prefix, setPrefix] = useState(sequence.prefix);
  const [width, setWidth] = useState(sequence.width);
  // SRF-04: the count restarts never, every year or every month.
  const [reset, setReset] = useState<'never' | 'year' | 'month'>(
    sequence.monthly ? 'month' : sequence.yearly ? 'year' : 'never'
  );
  const yearly = reset === 'year';
  const monthly = reset === 'month';
  const next = { prefix: prefix.trim().toUpperCase(), width, yearly, monthly };
  const changed =
    next.prefix !== sequence.prefix ||
    width !== sequence.width ||
    yearly !== sequence.yearly ||
    monthly !== Boolean(sequence.monthly);
  const badPrefix = !/^[A-Z]{1,6}$/.test(next.prefix);
  // Turning the yearly reset on or off continues that format's own counter, which starts at 1 the first time.
  const same = yearly === sequence.yearly && monthly === Boolean(sequence.monthly);
  const preview = previewCode({ ...next, last: same ? sequence.last : 0 });
  const label = f.l(sequence.label);
  const cell = 'h-11 whitespace-nowrap border-b border-line px-3';

  return (
    <tr className={cn(changed && 'bg-primary-soft/30')}>
      <td className={cell}>
        {label}
        {(sequence.gaps?.length ?? 0) > 0 && (
          <span className="ms-2 text-xs text-warning">
            {t('settings.finance.numbering.gaps', { list: sequence.gaps!.join(', ') })}
          </span>
        )}
      </td>
      <td className={cell}>
        <Input
          aria-label={t('settings.finance.numbering.prefixOf', { name: label })}
          aria-invalid={badPrefix || undefined}
          dir="ltr"
          disabled={!canEdit}
          value={prefix}
          maxLength={6}
          onChange={(e) => setPrefix(e.target.value.toUpperCase())}
          className="h-8 w-24 font-mono text-xs"
        />
      </td>
      <td className={cell}>
        <Select
          aria-label={t('settings.finance.numbering.widthOf', { name: label })}
          disabled={!canEdit}
          value={String(width)}
          onChange={(e) => setWidth(Number(e.target.value))}
          className="h-8 w-20 text-xs"
        >
          {[2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {f.number(n)}
            </option>
          ))}
        </Select>
      </td>
      <td className={cell}>
        <Select
          aria-label={t('settings.finance.numbering.yearlyOf', { name: label })}
          disabled={!canEdit}
          value={reset}
          onChange={(e) => setReset(e.target.value as 'never' | 'year' | 'month')}
          className="h-8 w-32 text-xs"
        >
          <option value="never">{t('settings.finance.numbering.resetNever')}</option>
          <option value="year">{t('settings.finance.numbering.resetYear')}</option>
          <option value="month">{t('settings.finance.numbering.resetMonth')}</option>
        </Select>
      </td>
      <td className={cn(cell, 'font-mono text-xs text-fg-muted')} dir="ltr">
        {preview}
      </td>
      <td className={cn(cell, 'text-end')}>
        {canEdit && changed && (
          <Button
            size="xs"
            variant="primary"
            loading={save.isPending}
            disabledReason={badPrefix ? t('settings.finance.numbering.badPrefix') : undefined}
            onClick={() =>
              save.mutate(
                { id: sequence.id, ...next },
                {
                  onSuccess: () => toast.success(t('settings.finance.numbering.saved', { code: preview })),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('common.save')}
          </Button>
        )}
      </td>
    </tr>
  );
}
