import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select } from '../../../components/ui/Input';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { isApiError } from '../../../lib/api';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { businessDay } from '../../../utils/periods';
import { currentTime } from '../../../lib/dates';
import { accountingRepository } from '../../accounting/repository';
import { useCanReadBooks, useExchangeRates } from '../../accounting/api';
import { FOREIGN_CURRENCIES, rateOn, type ForeignCurrency } from '../../finance/fx';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { SettingsCard } from './SettingsCard';

type Errors = Partial<Record<'currency' | 'rate' | 'effectiveDate' | 'form', string>>;

/**
 * NFR-02: AED is the base currency; a foreign supplier's bills are booked at the rate of their date and paid at the
 * rate of the payment day. The history is kept: a rate is never edited, a newer one takes over from its date.
 */
export function ExchangeRatesCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const canRead = useCanReadBooks();
  const rates = useExchangeRates();
  const canAdd = mayCall(role, 'accounting', 'addExchangeRate', false);
  const [shown, setShown] = useState<ForeignCurrency | ''>('');
  const rows = useMemo(() => (rates.data ?? []).filter((r) => !shown || r.currency === shown), [rates.data, shown]);
  const [today] = useState(() => businessDay(currentTime()));
  const current = FOREIGN_CURRENCIES.map((currency) => ({ currency, rate: rateOn(rates.data ?? [], currency, today) }));
  const head = 'h-9 whitespace-nowrap border-b border-line px-3 text-start text-xs font-medium text-fg-subtle';

  return (
    <SettingsCard title={t('settings.finance.fx.title')} description={t('settings.finance.fx.description')}>
      {canRead ? (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {current.map(({ currency, rate }) => (
              <Badge key={currency} tone={rate === undefined ? 'neutral' : 'info'}>
                {rate === undefined
                  ? t('settings.finance.fx.none', { currency })
                  : t('settings.finance.fx.current', {
                      currency,
                      rate: f.number(rate, { maximumFractionDigits: 6 })
                    })}
              </Badge>
            ))}
          </div>
          {canAdd && <AddRateForm today={today} />}
          <div className="max-w-xs">
            <Field label={t('settings.finance.fx.filter')} htmlFor="fx-filter">
              <Select id="fx-filter" value={shown} onChange={(e) => setShown(e.target.value as ForeignCurrency | '')}>
                <option value="">{t('settings.finance.fx.all')}</option>
                {FOREIGN_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={head}>{t('settings.finance.fx.currency')}</th>
                  <th className={head}>{t('settings.finance.fx.rate')}</th>
                  <th className={head}>{t('settings.finance.fx.from')}</th>
                  <th className={head}>{t('settings.finance.fx.source')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-3 py-2 font-medium">{r.currency}</td>
                    <td className="px-3 py-2 tabular-nums" dir="ltr">
                      {f.number(r.rate, { maximumFractionDigits: 6 })}
                    </td>
                    <td className="px-3 py-2">{f.date(r.effectiveDate)}</td>
                    <td className="px-3 py-2 text-fg-muted">{r.source ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="px-3 py-4 text-sm text-fg-subtle">{t('settings.finance.fx.empty')}</p>}
          </div>
        </div>
      ) : (
        <ReadOnlyNotice reason={t('settings.finance.revenue.booksOnly')} />
      )}
    </SettingsCard>
  );
}

function AddRateForm({ today }: { today: string }) {
  const { t } = useTranslation();
  const add = useCommand(accountingRepository.addExchangeRate);
  const [currency, setCurrency] = useState<ForeignCurrency>('EUR');
  const [rate, setRate] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(today);
  const [source, setSource] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = Number(rate);
    if (!rate.trim() || !(value > 0)) {
      setErrors({ rate: 'finance.fx.invalidRate' });
      return;
    }
    setErrors({});
    add.mutate(
      { currency, rate: value, effectiveDate, source: source.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(t('settings.finance.fx.saved', { currency }));
          setRate('');
          setSource('');
        },
        onError: (error) => {
          const fields = isApiError(error) ? (error.fieldErrors ?? {}) : {};
          setErrors(Object.keys(fields).length ? (fields as Errors) : { form: errorText(t, error) });
        }
      }
    );
  };

  return (
    <form className="grid gap-3 sm:grid-cols-5 sm:items-end" noValidate onSubmit={submit}>
      <Field label={t('settings.finance.fx.currency')} htmlFor="fx-currency">
        <Select id="fx-currency" value={currency} onChange={(e) => setCurrency(e.target.value as ForeignCurrency)}>
          {FOREIGN_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={t('settings.finance.fx.rateFor', { currency })}
        htmlFor="fx-rate"
        error={errors.rate ? t(errors.rate) : undefined}
        required
      >
        <Input
          id="fx-rate"
          inputMode="decimal"
          dir="ltr"
          value={rate}
          invalid={Boolean(errors.rate)}
          onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ''))}
        />
      </Field>
      <Field
        label={t('settings.finance.fx.from')}
        htmlFor="fx-date"
        error={errors.effectiveDate ? t(errors.effectiveDate) : undefined}
        required
      >
        <Input
          id="fx-date"
          type="date"
          max={today}
          value={effectiveDate}
          invalid={Boolean(errors.effectiveDate)}
          onChange={(e) => setEffectiveDate(e.target.value)}
        />
      </Field>
      <Field label={t('settings.finance.fx.source')} htmlFor="fx-source">
        <Input id="fx-source" value={source} onChange={(e) => setSource(e.target.value)} />
      </Field>
      <Button type="submit" variant="primary" icon={<PlusIcon />} loading={add.isPending}>
        {t('settings.finance.fx.add')}
      </Button>
      {errors.form && (
        <p role="alert" className="text-sm text-danger sm:col-span-5">
          {errors.form}
        </p>
      )}
    </form>
  );
}
