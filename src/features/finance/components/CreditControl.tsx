import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ShieldAlertIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useSettings } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useCreditByClient } from '../../backoffice/api';
import type { CreditStatus } from '../creditControl';
import type { InvoiceCredit } from '../invoiceCredit';
import { financeRepository } from '../repository';
import { creditTermsSchema, voidBillSchema } from '../schemas';

/** The credit hold badge, with the reasons as its title. Nothing when the customer is not on hold. */
export function CreditHoldBadge({ status }: { status?: CreditStatus }) {
  const { t } = useTranslation();
  if (!status?.onHold) return null;
  return (
    <span title={status.reasons.map((r) => t(`finance.credit.reasons.${r}`)).join(' · ')}>
      <Badge tone="danger" dot>
        {t('finance.credit.held')}
      </Badge>
    </span>
  );
}

type Dialog = 'terms' | 'hold' | 'release' | 'override' | null;

/**
 * ACC-07: why credit control stops a new invoice (the hold reasons, and the limit it would pass), with the GM's
 * override for the roles that may grant it. Nothing when the invoice may go ahead without one.
 */
export function InvoiceCreditGate({
  clientName,
  total,
  credit
}: {
  clientName: string;
  total: number;
  credit: InvoiceCredit;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const [open, setOpen] = useState(false);
  const { status, reasons } = credit;
  if (!status || reasons.length === 0) return null;
  const after = status.exposure + total;
  const passesLimit = status.creditLimit !== null && after - status.creditLimit > 0.004;
  const canOverride = mayCall(role, 'finance', 'overrideCreditHold', false);
  return (
    <div
      role="alert"
      className={`space-y-1 rounded-md border p-3 text-[13px] ${status.override ? 'border-border text-fg-muted' : 'border-danger text-danger'}`}
    >
      <p className="font-medium">{t('finance.credit.invoiceBlocked')}</p>
      <p>{reasons.map((r) => t(`finance.credit.reasons.${r}`)).join(' · ')}</p>
      {status.hold && <p>{t('finance.credit.heldBy', { reason: status.hold.reason })}</p>}
      {passesLimit && (
        <p>
          {t('finance.credit.invoiceProjected', {
            exposure: f.money(status.exposure),
            total: f.money(total),
            after: f.money(after),
            limit: f.money(status.creditLimit ?? 0)
          })}
        </p>
      )}
      {status.override ? (
        <p>{t('finance.credit.invoiceOverrideReady', { reason: status.override.reason })}</p>
      ) : canOverride ? (
        <Button size="xs" variant="primary" onClick={() => setOpen(true)}>
          {t('finance.credit.overrideAction')}
        </Button>
      ) : (
        <p>{t('finance.credit.invoiceAskGm')}</p>
      )}
      <ReasonDialog
        kind={open ? 'override' : null}
        clientId={status.clientId}
        clientName={clientName}
        amount={total}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

/** ACC-07: a customer's credit limit, terms, exposure and hold on its file, with the actions the role may take. */
export function CreditControlCard({ clientId, clientName }: { clientId: string; clientName: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const settings = useSettings();
  const credit = useCreditByClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  if (!mayCall(role, 'finance', 'creditControl', true)) return null;
  const status: CreditStatus = credit.get(clientId) ?? {
    clientId,
    creditLimit: null,
    paymentTermsDays: null,
    exposure: 0,
    available: null,
    maxOverdueDays: 0,
    onHold: false,
    reasons: [],
    hold: null,
    override: null
  };
  const canSet = mayCall(role, 'finance', 'setCreditTerms', false);
  const canHold = mayCall(role, 'finance', 'setCreditHold', false);
  const canOverride = mayCall(role, 'finance', 'overrideCreditHold', false);
  const fields = [
    {
      label: t('finance.credit.limit'),
      value: status.creditLimit === null ? t('finance.credit.noLimit') : f.money(status.creditLimit)
    },
    {
      label: t('finance.credit.terms'),
      value:
        status.paymentTermsDays === null
          ? t('finance.credit.defaultTerms', { n: settings.finance.invoiceDueDays })
          : t('finance.credit.termsDays', { n: status.paymentTermsDays })
    },
    { label: t('finance.credit.exposure'), value: f.money(status.exposure) },
    { label: t('finance.credit.available'), value: status.available === null ? '—' : f.money(status.available) },
    { label: t('finance.credit.maxOverdue'), value: f.number(status.maxOverdueDays) }
  ];

  return (
    <Card>
      <CardHeader
        title={t('finance.credit.title')}
        icon={<ShieldAlertIcon className="size-4 text-accent" />}
        action={
          status.onHold ? (
            <CreditHoldBadge status={status} />
          ) : (
            <Badge tone="success" dot>
              {t('finance.credit.clear')}
            </Badge>
          )
        }
      />
      <div className="space-y-3 px-5 pb-4">
        <dl className="grid gap-3 sm:grid-cols-5">
          {fields.map((x) => (
            <div key={x.label}>
              <dt className="text-xs text-fg-subtle">{x.label}</dt>
              <dd className="text-sm font-medium tabular-nums">{x.value}</dd>
            </div>
          ))}
        </dl>
        {status.onHold && (
          <p className="text-[13px] text-danger">
            {status.reasons.map((r) => t(`finance.credit.reasons.${r}`)).join(' · ')}
            {status.hold && <span className="block">{t('finance.credit.heldBy', { reason: status.hold.reason })}</span>}
          </p>
        )}
        {status.override && (
          <p className="text-[13px] text-fg-muted">
            {t('finance.credit.override', { reason: status.override.reason })} {t('finance.credit.overrideHint')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {canSet && (
            <Button size="sm" onClick={() => setDialog('terms')}>
              {t('finance.credit.edit')}
            </Button>
          )}
          {canHold &&
            (status.hold ? (
              <Button size="sm" onClick={() => setDialog('release')}>
                {t('finance.credit.release')}
              </Button>
            ) : (
              <Button size="sm" variant="danger" onClick={() => setDialog('hold')}>
                {t('finance.credit.hold')}
              </Button>
            ))}
          {canOverride && status.onHold && !status.override && (
            <Button size="sm" variant="primary" onClick={() => setDialog('override')}>
              {t('finance.credit.overrideAction')}
            </Button>
          )}
        </div>
      </div>
      <TermsDialog open={dialog === 'terms'} status={status} clientName={clientName} onClose={() => setDialog(null)} />
      <ReasonDialog kind={dialog} clientId={clientId} clientName={clientName} onClose={() => setDialog(null)} />
    </Card>
  );
}

function TermsDialog({
  open,
  status,
  clientName,
  onClose
}: {
  open: boolean;
  status: CreditStatus;
  clientName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const run = useCommand(financeRepository.setCreditTerms);
  return (
    <FormDialog
      key={`${status.clientId}-${open}`}
      schema={creditTermsSchema}
      serverError={run.error}
      open={open}
      onClose={onClose}
      title={t('finance.credit.editTitle', { name: clientName })}
      submitLabel={t('common.save')}
      busy={run.isPending}
      initial={{
        creditLimit: status.creditLimit === null ? '' : String(status.creditLimit),
        paymentTermsDays: status.paymentTermsDays === null ? '' : String(status.paymentTermsDays)
      }}
      fields={[
        { name: 'creditLimit', label: t('finance.credit.limit'), type: 'amount', hint: t('finance.credit.limitHint') },
        {
          name: 'paymentTermsDays',
          label: t('finance.credit.terms'),
          type: 'quantity',
          hint: t('finance.credit.termsHint')
        }
      ]}
      onSubmit={(v) =>
        run.mutate(
          { id: status.clientId, creditLimit: v.creditLimit, paymentTermsDays: v.paymentTermsDays },
          {
            onSuccess: () => {
              toast.success(t('finance.credit.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** Hold, release and the GM's override: each with its reason. */
function ReasonDialog({
  kind,
  clientId,
  clientName,
  amount,
  onClose
}: {
  kind: Dialog;
  clientId: string;
  clientName: string;
  /** The invoice the override is for: granted then also when only the limit stands in the way. */
  amount?: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const hold = useCommand(financeRepository.setCreditHold);
  const override = useCommand(financeRepository.overrideCreditHold);
  const open = kind === 'hold' || kind === 'release' || kind === 'override';
  const run = kind === 'override' ? override : hold;
  const title =
    kind === 'override'
      ? t('finance.credit.overrideTitle', { name: clientName })
      : kind === 'release'
        ? t('finance.credit.releaseTitle', { name: clientName })
        : t('finance.credit.holdTitle', { name: clientName });
  const done = {
    onSuccess: () => {
      toast.success(t('finance.credit.saved'));
      onClose();
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  return (
    <FormDialog
      key={`${clientId}-${kind ?? 'none'}`}
      schema={voidBillSchema}
      serverError={run.error}
      open={open}
      onClose={onClose}
      title={title}
      description={
        kind === 'override'
          ? t(amount === undefined ? 'finance.credit.overrideHint' : 'finance.credit.invoiceOverrideHint')
          : t('finance.credit.holdHint')
      }
      submitLabel={
        kind === 'override'
          ? t('finance.credit.overrideAction')
          : kind === 'release'
            ? t('finance.credit.release')
            : t('finance.credit.hold')
      }
      submitTone={kind === 'hold' ? 'danger' : 'primary'}
      busy={run.isPending}
      fields={[{ name: 'reason', label: t('finance.credit.reason'), type: 'textarea', required: true, full: true }]}
      onSubmit={(v) =>
        kind === 'override'
          ? override.mutate({ id: clientId, reason: v.reason, ...(amount === undefined ? {} : { amount }) }, done)
          : hold.mutate({ id: clientId, hold: kind === 'hold', reason: v.reason }, done)
      }
    />
  );
}
