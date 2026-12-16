import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PrinterIcon, TriangleAlertIcon } from 'lucide-react';
import type { Quotation } from '../../../types/records';

import { systemById } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { Dialog } from '../../../components/ui/Dialog';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Field } from '../../../components/ui/Input';
import { PercentInput } from '../../../components/ui/NumberInput';

import { useOnChange } from '../../../hooks/useOnChange';
import { useCommand } from '../../../lib/api/useCommand';
import { salesRepository } from '../../../features/sales/repository';
import { useClientById } from '../../../hooks/useLookups';
import { quotationDiscountSchema } from '../schemas';
import { cn } from '../../../lib/cn';
import { useContracts } from '../../handoff/api';
import { QuotationDocumentDialog } from './QuotationDocumentDialog';
import { QuotationVersions } from './QuotationVersions';
import { ScheduleChangePanel } from './ScheduleChangePanel';
import { RecordLinks } from '../../../components/ui/RecordLinks';
import { useRecordLinks } from '../../../hooks/useOpenRecord';
import { priceTotals } from '../../../utils/money';

/** Quotation detail: priced lines carried from the BOQ, editable discount while in draft, PDF. */
export function QuotationDialog({
  quotation,
  onClose,
  actions
}: {
  quotation: Quotation | null;
  onClose: () => void;
  /** Extra footer buttons from the page that opened it, such as Approve and Reject on Approvals. */
  actions?: ReactNode;
}) {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, canSeeCost } = usePermission();
  const [discount, setDiscount] = useState(0);
  const [printing, setPrinting] = useState(false);
  const save = useCommand(salesRepository.updateDiscount);
  const contracts = useContracts().data;
  const recordLinks = useRecordLinks();

  useOnChange(quotation, (next) => {
    if (next) setDiscount(next.discount);
  });

  if (!quotation) return <Dialog open={false} onClose={onClose} title="" />;
  const q = quotation;
  const money = (v: number) => f.money(v);
  const editable = q.status === 'draft' && can('sales', 'edit');
  // The figures follow the discount being typed, with the same rounding the saved quotation will have.
  const { net, total } = priceTotals(q.subtotal, discount, q.vat);
  const margin = net > 0 ? ((net - q.cost) / net) * 100 : 0;
  const clientName = f.l(clientById(q.clientId)?.name);
  const contract = contracts?.find((c) => c.quotationId === q.id);
  // After the customer signs, a schedule change is a project variation, not a quotation change.
  const scheduleLocked =
    q.status === 'rejected' ||
    q.status === 'expired' ||
    (contract !== undefined && contract.status !== 'draft' && contract.status !== 'signaturePending');

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm">{q.code}</span>
          <Badge>v{f.number(q.version)}</Badge>
          <StatusBadge status={q.status} />
        </span>
      }
      description={`${clientName} · ${f.l(q.title)}`}
      footer={
        <>
          {actions}
          <Button size="sm" icon={<PrinterIcon />} onClick={() => setPrinting(true)}>
            {t('quotes.document.open')}
          </Button>
          {editable && (
            <Button
              size="sm"
              variant="primary"
              loading={save.isPending}
              disabled={discount === q.discount}
              onClick={() =>
                save.mutate(
                  { id: q.id, value: discount },
                  {
                    onSuccess: () => {
                      toast.success(t('quotes.savedToast'));
                      onClose();
                    },
                    onError: () => toast.error(t('common.errorTitle'))
                  }
                )
              }
            >
              {t('common.save')}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4 text-[13px]">
        {q.paymentReview === 'accountsReturned' && q.paymentReviewComment && (
          <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
            <span>
              <span className="font-medium">{t('quotes.returnedByAccounts')}</span> {q.paymentReviewComment}
            </span>
          </p>
        )}
        {q.rejection && (
          <p className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-danger">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
            {f.l(q.rejection)}
          </p>
        )}
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-subtle">
          <span>
            {t('quotes.fromBoq')} <span className="font-mono text-fg-muted">{q.boqCode}</span>{' '}
            <span className="text-fg-muted">{t('quotes.boqVersion', { n: f.number(q.boqVersion) })}</span>
          </span>
          <span>
            {t('quotes.fromSurvey')} <span className="font-mono text-fg-muted">{q.surveyCode}</span>
          </span>
          {q.validUntil && (
            <span>
              {t('quotes.validUntil')}: <span className="text-fg-muted">{f.date(q.validUntil)}</span>
            </span>
          )}
        </div>
        <ol className="grid grid-cols-3 gap-2" aria-label={t('quotes.reviewFlow')}>
          {(['accounts', 'gm', 'send'] as const).map((step, index) => {
            // A step is done once the quotation has moved past it.
            const reached =
              step === 'accounts'
                ? q.paymentReview === 'gmPending' || q.paymentReview === 'approved'
                : q.paymentReview === 'approved';
            return (
              <li
                key={step}
                className={cn(
                  'rounded-lg border px-3 py-2 text-center text-xs',
                  reached ? 'border-success/40 bg-success-soft text-success' : 'border-line text-fg-subtle'
                )}
              >
                {f.number(index + 1)}. {t(`quotes.review.${step}`)}
              </li>
            );
          })}
        </ol>
        <ScheduleChangePanel q={q} locked={scheduleLocked} total={total} />
        <ul className="divide-y divide-line rounded-lg border border-line">
          {q.lines.map((l) => (
            <li key={l.system} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="flex items-center gap-2 text-fg-muted">
                <span className="size-2 rounded-sm" style={{ backgroundColor: systemById[l.system].color }} />
                {f.l(systemById[l.system].label)}
              </span>
              <span className="tabular-nums">{money(l.amount)}</span>
            </li>
          ))}
        </ul>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('quotes.discount')}
            htmlFor="quote-discount"
            hint={discount > 10 ? t('boq.discountApproval') : undefined}
          >
            <PercentInput
              id="quote-discount"
              min={0}
              max={40}
              step={0.1}
              disabled={!editable}
              value={String(discount)}
              onChange={(value) => {
                const parsed = quotationDiscountSchema.safeParse(value);
                if (parsed.success) setDiscount(parsed.data);
              }}
            />
          </Field>
          <dl className="space-y-1.5">
            <div className="flex justify-between">
              <dt className="text-fg-muted">{t('quotes.subtotal')}</dt>
              <dd className="tabular-nums">{money(q.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-fg-muted">{t('quotes.net')}</dt>
              <dd className="tabular-nums">{money(net)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-fg-muted">{t('boq.vat', { rate: f.percent(q.vat) })}</dt>
              <dd className="tabular-nums">{money((net * q.vat) / 100)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-1.5 font-semibold">
              <dt>{t('quotes.total')}</dt>
              <dd className="tabular-nums">{money(total)}</dd>
            </div>
            {canSeeCost && (
              <div className="flex justify-between text-xs">
                <dt className="text-fg-subtle">{t('quotes.margin')}</dt>
                <dd className="tabular-nums">{f.percent(margin, 1)}</dd>
              </div>
            )}
          </dl>
        </div>
        {(q.items?.length ?? 0) > 0 && (
          <details className="rounded-lg border border-line">
            <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-fg-muted">
              {t('quotes.document.items', { n: f.number(q.items?.length ?? 0) })}
            </summary>
            <ul className="divide-y divide-line border-t border-line">
              {q.items?.map((i, k) => (
                <li key={k} className="flex items-start justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block">{f.l(i.name)}</span>
                    <span className="block text-xs text-fg-subtle">
                      {[i.brand, i.model].filter(Boolean).join(' · ')} · {f.number(i.qty)} × {money(i.unitPrice)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">{money(i.amount)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <QuotationVersions key={q.id} q={q} />
        {printing && <QuotationDocumentDialog q={q} onClose={() => setPrinting(false)} />}
        <RecordLinks
          onNavigate={onClose}
          links={recordLinks([
            { nav: 'clients', label: t('recSales.client'), to: `/clients/${q.clientId}` },
            { nav: 'pipeline', label: t('recSales.deal'), to: q.dealId && `/sales/pipeline?open=${q.dealId}` },
            { nav: 'boq', label: `${t('recSales.boq')} ${q.boqCode}`, to: q.boqCode && `/presales/boq/${q.boqCode}` },
            {
              nav: 'site-surveys',
              label: `${t('recSales.survey')} ${q.surveyCode}`,
              to: q.surveyCode && `/presales/surveys?open=${q.surveyCode}`
            },
            {
              nav: 'contracts',
              label: contract ? `${t('recSales.contract')} ${contract.code}` : '',
              to: contract && `/sales/contracts?open=${contract.id}`
            }
          ])}
        />
      </div>
    </Dialog>
  );
}
