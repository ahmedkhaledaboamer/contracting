import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { vatTreatments, type VatTreatment } from '../../../types/backoffice';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { useClientById, useSettings } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Input, Select } from '../../../components/ui/Input';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { useBillableTerms, useBoqBilling, useInvoices } from '../../backoffice/api';
import { useProjects } from '../../operations/api';
import { openInstallments } from '../installments';
import { boqExcess } from '../boqBilling';
import { financeRepository } from '../repository';
import { InvoiceCreditGate } from './CreditControl';
import { useInvoiceCredit } from '../invoiceCredit';

type Basis = 'full' | 'amount' | 'percent' | 'items';
interface Row {
  boqItemId: string;
  description: string;
  qty: string;
  unitPrice: string;
}

const blankRow: Row = { boqItemId: '', description: '', qty: '1', unitPrice: '' };
const rowAmount = (r: Row) => Math.round(Number(r.qty || 0) * Number(r.unitPrice || 0) * 100) / 100;

/** FIN-03: an invoice for all that is left of an installment, an amount, a percentage of it, or items. */
export function NewInvoiceDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const { taxRates } = useSettings();
  const projects = useProjects();
  const terms = useBillableTerms();
  const invoices = useInvoices();
  const create = useCommand(financeRepository.createInvoice);
  const [projectId, setProjectId] = useState('');
  const [treatment, setTreatment] = useState<VatTreatment>('standard');
  const [term, setTerm] = useState('');
  const [basis, setBasis] = useState<Basis>('full');
  const [value, setValue] = useState('');
  const [rows, setRows] = useState<Row[]>([blankRow]);

  const billable = (projects.data ?? []).filter((p) => (terms.data?.[p.id] ?? []).length > 0);
  const project = billable.find((p) => p.id === projectId);
  const left = project
    ? openInstallments(
        project.value,
        project.paymentTerms,
        (invoices.data ?? []).filter((i) => i.projectId === project.id),
        0
      )
    : new Map<number, { net: number; vat: number }>();
  const open = project ? (terms.data?.[project.id] ?? []) : [];
  const termIndex = term === '' ? -1 : Number(term);
  const rest = left.get(termIndex)?.net ?? 0;
  /** Descriptions already on the project, offered while typing one; any other text is fine. */
  const suggestions = [
    ...new Set(
      project
        ? [
            ...project.boqItems.map((i) => f.l(i.name)),
            ...project.phases.map((p) => f.l(p.name)),
            ...project.variations.map((v) => f.l(v.description))
          ].filter(Boolean)
        : []
    )
  ];
  // FIN-03-EXT-01: what is left of each BOQ line, in quantity and amount, after change orders and credit notes.
  const boqStatus = useBoqBilling(project?.id).data ?? [];
  const boq = new Map(boqStatus.map((b) => [b.id, b]));
  const overBoq = boqExcess(
    boqStatus,
    rows.map((r) => ({
      ...(r.boqItemId ? { boqItemId: r.boqItemId } : {}),
      qty: Number(r.qty || 0),
      amount: rowAmount(r)
    }))
  );
  const net =
    basis === 'full'
      ? rest
      : basis === 'amount'
        ? Number(value || 0)
        : basis === 'percent'
          ? Math.round(rest * Number(value || 0)) / 100
          : rows.reduce((s, r) => s + rowAmount(r), 0);
  const tooMuch = net - rest > 0.004;
  // ACC-07: the total with VAT this invoice adds to what the customer owes, against its hold and credit limit.
  const country = project ? clientById(project.clientId)?.country : undefined;
  const vatRate = treatment === 'standard' ? (taxRates.find((r) => r.country === country)?.rate ?? 5) : 0;
  const total = Math.round(net * (1 + vatRate / 100) * 100) / 100;
  const credit = useInvoiceCredit(project?.clientId, total);
  const ready =
    !credit.blocked &&
    termIndex >= 0 &&
    net >= 0.01 &&
    !tooMuch &&
    (basis !== 'items' ||
      (!overBoq && rows.every((r) => r.description.trim() && Number(r.qty) > 0 && Number(r.unitPrice || 0) >= 0)));
  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((all) => all.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const submit = () =>
    create.mutate(
      {
        projectId,
        termIndex,
        vatTreatment: treatment,
        basis,
        ...(basis === 'amount' ? { amount: net } : {}),
        ...(basis === 'percent' ? { percent: Number(value) } : {}),
        ...(basis === 'items'
          ? {
              lines: rows.map((r) => ({
                ...(r.boqItemId ? { boqItemId: r.boqItemId } : {}),
                description: r.description.trim(),
                qty: Number(r.qty),
                unitPrice: Number(r.unitPrice || 0)
              }))
            }
          : {})
      },
      {
        onSuccess: (inv) => {
          toast.success(t('finance.inv.created', { code: inv.code }), { description: t('finance.inv.createdBody') });
          onClose();
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('finance.inv.new')}
      description={t('finance.inv.newHint')}
      footer={
        <Button variant="primary" size="sm" disabled={!ready} loading={create.isPending} onClick={submit}>
          {t('finance.inv.createOne')}
        </Button>
      }
    >
      <div className="space-y-3">
        <Select
          aria-label={t('projects.pick')}
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setTerm('');
            setRows([blankRow]);
          }}
        >
          <option value="">{t('common.choose')}</option>
          {billable.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {f.l(clientById(p.clientId)?.name)}
            </option>
          ))}
        </Select>
        <label className="grid gap-1 text-xs text-fg-subtle">
          {t('vat.treatment')}
          <Select value={treatment} onChange={(e) => setTreatment(e.target.value as VatTreatment)}>
            {vatTreatments.map((v) => (
              <option key={v} value={v}>
                {t(`vat.treatments.${v}`)} · {t(`vat.rates.${v}`)}
              </option>
            ))}
          </Select>
          <span className="text-[11px] text-fg-subtle">{t(`vat.hints.${treatment}`)}</span>
        </label>
        {project && (
          <label className="grid gap-1 text-xs text-fg-subtle">
            {t('finance.ar.installment')}
            <Select value={term} onChange={(e) => setTerm(e.target.value)}>
              <option value="">{t('common.choose')}</option>
              {open.map((i) => (
                <option key={i} value={i}>
                  {f.l(project.paymentTerms[i].label)} ·{' '}
                  {t('finance.inv.termLeft', { v: f.money(left.get(i)?.net ?? 0) })}
                </option>
              ))}
            </Select>
          </label>
        )}
        {termIndex >= 0 && (
          <>
            <SegmentedControl<Basis>
              ariaLabel={t('finance.inv.basis')}
              value={basis}
              onChange={(next) => {
                setBasis(next);
                setValue('');
              }}
              options={(['full', 'amount', 'percent', 'items'] as const).map((b) => ({
                value: b,
                label: t(`finance.inv.basisOf.${b}`)
              }))}
            />
            {(basis === 'amount' || basis === 'percent') && (
              <label className="grid gap-1 text-xs text-fg-subtle">
                {t(`finance.inv.basisValue.${basis}`)}
                <Input
                  type="number"
                  min={0}
                  max={basis === 'percent' ? 100 : undefined}
                  step="0.01"
                  value={value}
                  invalid={tooMuch}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
            )}
            {basis === 'items' && (
              <div className="space-y-2">
                <datalist id="invoice-items">
                  {suggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
                {rows.map((r, i) => (
                  <div key={i} className="grid grid-cols-[1fr_72px_112px_auto] items-center gap-2">
                    {project && project.boqItems.length > 0 && (
                      <Select
                        className="col-span-full"
                        aria-label={t('finance.inv.line.boq')}
                        value={r.boqItemId}
                        onChange={(e) => {
                          const item = project.boqItems.find((b) => b.id === e.target.value);
                          const line = item && boq.get(item.id);
                          setRow(
                            i,
                            item
                              ? {
                                  boqItemId: item.id,
                                  description: f.l(item.name),
                                  qty: String(Math.max(0, line?.remainingQty ?? 0)),
                                  unitPrice: String(line?.unitRate ?? '')
                                }
                              : { boqItemId: '' }
                          );
                        }}
                      >
                        <option value="">{t('finance.inv.line.notBoq')}</option>
                        {project.boqItems.map((b) => (
                          <option key={b.id} value={b.id} disabled={(boq.get(b.id)?.remainingQty ?? 0) <= 0}>
                            {t('finance.inv.line.boqLeftAmount', {
                              name: f.l(b.name),
                              left: f.number(boq.get(b.id)?.remainingQty ?? 0),
                              qty: f.number(b.qty),
                              amount: f.money(boq.get(b.id)?.remainingAmount ?? 0)
                            })}
                          </option>
                        ))}
                      </Select>
                    )}
                    <Input
                      list="invoice-items"
                      aria-label={t('finance.inv.line.description')}
                      placeholder={t('finance.inv.line.description')}
                      value={r.description}
                      onChange={(e) => setRow(i, { description: e.target.value })}
                    />
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      aria-label={t('finance.inv.line.qty')}
                      value={r.qty}
                      onChange={(e) => setRow(i, { qty: e.target.value })}
                    />
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      aria-label={t('finance.inv.line.unitPrice')}
                      placeholder={t('finance.inv.line.unitPrice')}
                      value={r.unitPrice}
                      onChange={(e) => setRow(i, { unitPrice: e.target.value })}
                    />
                    <Button
                      size="iconSm"
                      variant="ghost"
                      aria-label={t('common.delete')}
                      disabled={rows.length === 1}
                      onClick={() => setRows((all) => all.filter((_, k) => k !== i))}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                ))}
                <Button size="xs" icon={<PlusIcon />} onClick={() => setRows((all) => [...all, blankRow])}>
                  {t('finance.inv.addLine')}
                </Button>
              </div>
            )}
            {basis === 'items' && overBoq && <p className="text-[13px] text-danger">{t(overBoq)}</p>}
            <p className={`text-[13px] ${tooMuch ? 'text-danger' : 'text-fg-muted'}`}>
              {tooMuch ? t('finance.inv.overInstallment') : t('finance.inv.beforeVat', { v: f.money(net) })}
            </p>
          </>
        )}
        {project && termIndex >= 0 && net >= 0.01 && (
          <InvoiceCreditGate clientName={f.l(clientById(project.clientId)?.name)} total={total} credit={credit} />
        )}
      </div>
    </Dialog>
  );
}
