import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ScaleIcon } from 'lucide-react';
import type { Invoice, PaymentPromise } from '../../../types/backoffice';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { FormDialog } from '../../../components/ui/FormDialog';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { currentTime } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { openBalance } from '../../../utils/finance';
import { businessDay } from '../../../utils/periods';
import { useProvisions } from '../../backoffice/api';
import type { CreditProvision } from '../creditControl';
import { financeRepository } from '../repository';
import { promiseSchema, voidBillSchema } from '../schemas';

const promiseTone: Record<NonNullable<PaymentPromise['status']>, Tone> = {
  open: 'info',
  kept: 'success',
  broken: 'danger'
};

/** ACC-07: a promise's follow-up status. */
export function PromiseBadge({ promise }: { promise: PaymentPromise }) {
  const { t } = useTranslation();
  const f = useFormat();
  const status = promise.status ?? 'open';
  return (
    <span
      title={t('finance.promise.received', {
        received: f.money(promise.received ?? 0),
        amount: f.money(promise.amount)
      })}
    >
      <Badge tone={promiseTone[status]} dot>
        {t(`finance.promise.status.${status}`)} · {f.date(promise.date)}
      </Badge>
    </span>
  );
}

/** ACC-07: records what the customer promised to pay on an overdue invoice, and by when. */
export function PromiseDialog({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const { t } = useTranslation();
  const run = useCommand(financeRepository.addPaymentPromise);
  const today = businessDay(currentTime());
  const open = invoice ? openBalance(invoice) : 0;
  return (
    <FormDialog
      key={invoice?.id ?? 'none'}
      schema={promiseSchema(open, today)}
      serverError={run.error}
      open={invoice !== null}
      onClose={onClose}
      title={t('finance.promise.addTitle', { code: invoice?.code ?? '' })}
      description={t('finance.promise.hint')}
      submitLabel={t('finance.promise.add')}
      busy={run.isPending}
      initial={{ date: today, amount: String(open), note: '' }}
      fields={[
        { name: 'date', label: t('finance.promise.date'), type: 'date', required: true },
        { name: 'amount', label: t('finance.promise.amount'), type: 'amount', required: true },
        { name: 'note', label: t('finance.promise.note'), type: 'textarea', full: true }
      ]}
      onSubmit={(v) =>
        invoice &&
        run.mutate(
          { id: invoice.id, date: v.date, amount: v.amount, ...(v.note ? { note: v.note } : {}) },
          {
            onSuccess: () => {
              toast.success(t('finance.promise.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/**
 * ACC-07: the doubtful-debt (ECL) provision the aging calls for at the Settings rates, what is on the books, and the
 * provisions posted. Posting replaces the one on the books; a posted one can be reversed with a reason.
 */
export function ProvisionCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const allowed = mayCall(role, 'finance', 'listProvisions', true);
  const view = useProvisions(allowed);
  const post = useCommand(financeRepository.postProvision);
  const [reversing, setReversing] = useState<CreditProvision | null>(null);
  if (!allowed || !view.data) return null;
  const { preview, current, provisions } = view.data;
  const canPost = mayCall(role, 'finance', 'postProvision', false);
  const canReverse = mayCall(role, 'finance', 'reverseProvision', false);
  const cell = 'px-3 py-2';

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={t('finance.ecl.title')}
        subtitle={t('finance.ecl.hint')}
        icon={<ScaleIcon className="size-4 text-accent" />}
        action={
          canPost && (
            <Button
              size="sm"
              variant="primary"
              loading={post.isPending}
              disabledReason={preview.total < 0.01 ? t('finance.ecl.nothing') : undefined}
              onClick={() =>
                post.mutate(undefined, {
                  onSuccess: (p) => toast.success(t('finance.ecl.posted', { code: p.code })),
                  onError: (error) => toast.error(errorText(t, error))
                })
              }
            >
              {t('finance.ecl.post')}
            </Button>
          )
        }
      />
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full text-[13px]" aria-label={t('finance.ecl.title')}>
          <thead className="bg-surface-2/40 text-xs text-fg-subtle">
            <tr>
              <th scope="col" className={`${cell} text-start font-medium`}>
                {t('finance.ecl.bucket')}
              </th>
              <th scope="col" className={`${cell} text-end font-medium`}>
                {t('finance.ecl.balance')}
              </th>
              <th scope="col" className={`${cell} text-end font-medium`}>
                {t('finance.ecl.rate')}
              </th>
              <th scope="col" className={`${cell} text-end font-medium`}>
                {t('finance.ecl.amount')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums">
            {preview.buckets.map((b) => (
              <tr key={b.bucket}>
                <td className={cell}>{t(`finance.ar.${b.bucket}`)}</td>
                <td className={`${cell} text-end`}>{f.money(b.balance)}</td>
                <td className={`${cell} text-end`}>{f.percent(b.percent, 1)}</td>
                <td className={`${cell} text-end`}>{f.money(b.amount)}</td>
              </tr>
            ))}
            <tr className="font-medium">
              <td className={cell} colSpan={3}>
                {t('finance.ecl.total')}
              </td>
              <td className={`${cell} text-end`}>{f.money(preview.total)}</td>
            </tr>
            <tr className="text-fg-muted">
              <td className={cell} colSpan={3}>
                {t('finance.ecl.current')}
              </td>
              <td className={`${cell} text-end`}>{f.money(current)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="space-y-2 px-5 py-4">
        <h3 className="text-xs font-medium text-fg-subtle">{t('finance.ecl.history')}</h3>
        {provisions.length === 0 ? (
          <p className="text-[13px] text-fg-subtle">{t('finance.ecl.none')}</p>
        ) : (
          <ul className="divide-y divide-line text-[13px]">
            {provisions.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="font-mono text-xs">{p.code}</span>
                <span className="text-fg-muted">{f.date(p.asOf)}</span>
                <span className="tabular-nums">{f.money(p.amount)}</span>
                <Badge tone={p.status === 'posted' ? 'success' : 'neutral'}>
                  {t(`finance.ecl.statuses.${p.status}`)}
                </Badge>
                {p.reversed && <span className="text-xs text-fg-subtle">{p.reversed.reason}</span>}
                {canReverse && p.status === 'posted' && (
                  <Button size="xs" variant="ghost" onClick={() => setReversing(p)}>
                    {t('finance.ecl.reverse')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ReverseProvisionDialog provision={reversing} onClose={() => setReversing(null)} />
    </Card>
  );
}

function ReverseProvisionDialog({ provision, onClose }: { provision: CreditProvision | null; onClose: () => void }) {
  const { t } = useTranslation();
  const run = useCommand(financeRepository.reverseProvision);
  return (
    <FormDialog
      key={provision?.id ?? 'none'}
      schema={voidBillSchema}
      serverError={run.error}
      open={provision !== null}
      onClose={onClose}
      title={t('finance.ecl.reverseTitle', { code: provision?.code ?? '' })}
      submitLabel={t('finance.ecl.reverse')}
      submitTone="danger"
      busy={run.isPending}
      fields={[{ name: 'reason', label: t('finance.credit.reason'), type: 'textarea', required: true, full: true }]}
      onSubmit={(v) =>
        provision &&
        run.mutate(
          { id: provision.id, reason: v.reason },
          {
            onSuccess: (p) => {
              toast.success(t('finance.ecl.reversed', { code: p.code }));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
