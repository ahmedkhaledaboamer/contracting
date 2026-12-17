import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { z } from 'zod';
import type { CashAdvance, ExpenseLineInput, ExpenseMoneyMethod } from '../../../types/expenses';
import { expenseMoneyMethods } from '../../../types/expenses';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Field, Input, Select } from '../../../components/ui/Input';
import { AmountInput } from '../../../components/ui/AmountInput';
import { useFixedList } from '../../../hooks/useFixedLists';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { date, minText, numberText, text } from '../../../lib/validation';
import { readUpload } from '../../../utils/readUpload';
import { receiptFileError } from '../../../utils/dataFile';
import { useProjects } from '../../operations/api';
import { financeRepository } from '../repository';
import { useBankAccountField } from '../../accounting/components/useBankAccountField';
import { todayDubai } from '../advanceViews';

const ROLE_FREE = '';

const after = (t: TFunction, close: () => void, done: string) => ({
  onSuccess: () => {
    toast.success(t(done));
    close();
  },
  onError: (error: unknown) => toast.error(errorText(t, error))
});

/* ---------- request an advance ---------- */

const advanceSchema = z.object({
  employeeId: z.string().default(''),
  amount: numberText({ min: 1 }),
  purpose: minText(3),
  dueDate: date(),
  projectId: z.string().default('')
});

/** Asks for a cash advance: for oneself, or (Accounts, CEO, GM) for an employee picked from the list. */
export function RequestAdvanceDialog({
  open,
  onClose,
  employees
}: {
  open: boolean;
  onClose: () => void;
  /** Offered when the asker may ask for someone else. */
  employees?: { value: string; label: string }[];
}) {
  const { t } = useTranslation();
  const projects = useProjects();
  const request = useCommand(financeRepository.requestAdvance);
  return (
    <FormDialog
      key={open ? 'open' : 'closed'}
      open={open}
      onClose={onClose}
      schema={advanceSchema}
      serverError={request.error}
      busy={request.isPending}
      title={t('finance.expenses.requestAdvance')}
      submitLabel={t('finance.expenses.send')}
      initial={{ dueDate: todayDubai() }}
      fields={[
        ...(employees
          ? [
              {
                name: 'employeeId',
                label: t('finance.petty.employee'),
                type: 'select' as const,
                options: [{ value: ROLE_FREE, label: t('finance.expenses.myself') }, ...employees]
              }
            ]
          : []),
        { name: 'amount', label: t('finance.petty.amountAed'), type: 'amount', required: true },
        { name: 'dueDate', label: t('finance.expenses.dueDate'), type: 'date', required: true },
        { name: 'purpose', label: t('finance.expenses.purpose'), required: true, full: true },
        {
          name: 'projectId',
          label: t('projects.pick'),
          type: 'select',
          options: [
            { value: '', label: t('finance.bill.noProject') },
            ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.code }))
          ]
        }
      ]}
      onSubmit={(v) =>
        request.mutate(
          {
            employeeId: v.employeeId || undefined,
            amount: v.amount,
            purpose: v.purpose,
            dueDate: v.dueDate,
            projectId: v.projectId || undefined
          },
          after(t, onClose, 'finance.expenses.requested')
        )
      }
    />
  );
}

/* ---------- spending lines ---------- */

interface LineDraft {
  category: string;
  description: string;
  amount: string;
  date: string;
  projectId: string;
  receiptNo: string;
  supplier: string;
  trn: string;
  noReceiptReason: string;
  file?: { name: string; url: string };
}

const blankLine = (): LineDraft => ({
  category: '',
  description: '',
  amount: '',
  date: todayDubai(),
  projectId: '',
  receiptNo: '',
  supplier: '',
  trn: '',
  noReceiptReason: ''
});

/** Spending lines with their evidence: a receipt (number, supplier, TRN for VAT), its file, or why there is none. */
function LinesEditor({ lines, onChange }: { lines: LineDraft[]; onChange: (lines: LineDraft[]) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const projects = useProjects();
  const categories = useFixedList('expenseCategories').filter((c) => c.active);
  const set = (i: number, change: Partial<LineDraft>) =>
    onChange(lines.map((l, n) => (n === i ? { ...l, ...change } : l)));
  return (
    <div className="space-y-3">
      {lines.map((l, i) => (
        <fieldset key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs font-medium text-fg-muted">
            {t('finance.expenses.lineN', { n: i + 1 })}
          </legend>
          <Field label={t('finance.petty.category')} required>
            <Select value={l.category} onChange={(e) => set(i, { category: e.target.value })}>
              <option value="">{t('finance.expenses.pick')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.label.en}>
                  {f.l(c.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('finance.petty.amountAed')} required>
            <AmountInput value={l.amount} onChange={(amount) => set(i, { amount })} />
          </Field>
          <Field label={t('finance.petty.description')} required className="sm:col-span-2">
            <Input value={l.description} onChange={(e) => set(i, { description: e.target.value })} />
          </Field>
          <Field label={t('finance.expenses.receiptDate')} required>
            <Input type="date" value={l.date} max={todayDubai()} onChange={(e) => set(i, { date: e.target.value })} />
          </Field>
          <Field label={t('projects.pick')}>
            <Select value={l.projectId} onChange={(e) => set(i, { projectId: e.target.value })}>
              <option value="">{t('finance.bill.noProject')}</option>
              {(projects.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('finance.petty.receiptNo')}>
            <Input value={l.receiptNo} onChange={(e) => set(i, { receiptNo: e.target.value })} />
          </Field>
          <Field label={t('finance.petty.receiptSupplier')}>
            <Input value={l.supplier} onChange={(e) => set(i, { supplier: e.target.value })} />
          </Field>
          <Field label={t('finance.petty.receiptTrn')} hint={t('finance.petty.taxReceiptHint')}>
            <Input value={l.trn} inputMode="numeric" onChange={(e) => set(i, { trn: e.target.value })} />
          </Field>
          <Field label={t('finance.petty.attachment')} hint={l.file?.name ?? t('finance.petty.attachmentHint')}>
            <Input
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const picked = e.target.files?.[0];
                if (!picked) return set(i, { file: undefined });
                const up = await readUpload(picked);
                const error = receiptFileError(up.dataUrl);
                if (error) return toast.error(t(error));
                set(i, { file: { name: up.name, url: up.dataUrl } });
              }}
            />
          </Field>
          {!l.file && !l.receiptNo.trim() && (
            <Field label={t('finance.expenses.noReceiptReason')} className="sm:col-span-2" required>
              <Input value={l.noReceiptReason} onChange={(e) => set(i, { noReceiptReason: e.target.value })} />
            </Field>
          )}
          {lines.length > 1 && (
            <div className="sm:col-span-2">
              <Button
                size="xs"
                variant="ghost"
                icon={<Trash2Icon />}
                onClick={() => onChange(lines.filter((_, n) => n !== i))}
              >
                {t('finance.expenses.removeLine')}
              </Button>
            </div>
          )}
        </fieldset>
      ))}
      <Button size="sm" icon={<PlusIcon />} onClick={() => onChange([...lines, blankLine()])}>
        {t('finance.expenses.addLine')}
      </Button>
    </div>
  );
}

/** The lines as the API takes them; lines left completely empty are dropped. */
function toInput(lines: LineDraft[], categoryOf: (en: string) => { en: string; ar: string }): ExpenseLineInput[] {
  return lines
    .filter((l) => l.amount || l.description || l.category)
    .map((l) => ({
      category: categoryOf(l.category),
      description: l.description,
      amount: Number(l.amount),
      date: l.date,
      ...(l.projectId ? { projectId: l.projectId } : {}),
      ...(l.receiptNo.trim()
        ? { receipt: { no: l.receiptNo, supplier: l.supplier, ...(l.trn.trim() ? { trn: l.trn.trim() } : {}) } }
        : {}),
      ...(l.file ? { attachment: l.file } : {}),
      ...(l.noReceiptReason.trim() ? { noReceiptReason: l.noReceiptReason } : {})
    }));
}

const useCategoryOf = () => {
  const list = useFixedList('expenseCategories');
  return (en: string) => list.find((c) => c.label.en === en)?.label ?? { en, ar: en };
};

/* ---------- settle an advance ---------- */

export function SettleAdvanceDialog({ advance, onClose }: { advance: CashAdvance | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const settle = useCommand(financeRepository.settleAdvance);
  const categoryOf = useCategoryOf();
  const [lines, setLines] = useState<LineDraft[]>([blankLine()]);
  const [returned, setReturned] = useState('');
  const [method, setMethod] = useState<ExpenseMoneyMethod>('pettyCash');
  const close = () => {
    setLines([blankLine()]);
    setReturned('');
    onClose();
  };
  if (!advance) return null;
  return (
    <Dialog
      open
      size="lg"
      onClose={close}
      title={t('finance.expenses.settleTitle', { code: advance.code })}
      description={t('finance.expenses.settleHint', { amount: f.money(advance.outstanding) })}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            loading={settle.isPending}
            onClick={() =>
              settle.mutate(
                {
                  id: advance.id,
                  lines: toInput(lines, categoryOf),
                  ...(Number(returned) > 0 ? { returned: Number(returned), returnMethod: method } : {})
                },
                after(t, close, 'finance.expenses.settlementSent')
              )
            }
          >
            {t('finance.expenses.send')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <LinesEditor lines={lines} onChange={setLines} />
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t('finance.expenses.returned')}>
            <AmountInput value={returned} onChange={setReturned} />
          </Field>
          <Field label={t('finance.expenses.method')}>
            <Select value={method} onChange={(e) => setMethod(e.target.value as ExpenseMoneyMethod)}>
              {expenseMoneyMethods.map((m) => (
                <option key={m} value={m}>
                  {t(`finance.expenses.methods.${m}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Dialog>
  );
}

/* ---------- submit a claim ---------- */

export function ClaimDialog({
  open,
  onClose,
  employees
}: {
  open: boolean;
  onClose: () => void;
  employees?: { value: string; label: string }[];
}) {
  const { t } = useTranslation();
  const submit = useCommand(financeRepository.submitClaim);
  const categoryOf = useCategoryOf();
  const [lines, setLines] = useState<LineDraft[]>([blankLine()]);
  const [purpose, setPurpose] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const close = () => {
    setLines([blankLine()]);
    setPurpose('');
    setEmployeeId('');
    onClose();
  };
  return (
    <Dialog
      open={open}
      size="lg"
      onClose={close}
      title={t('finance.expenses.newClaim')}
      description={t('finance.expenses.claimHint')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            loading={submit.isPending}
            onClick={() =>
              submit.mutate(
                { employeeId: employeeId || undefined, purpose, lines: toInput(lines, categoryOf) },
                after(t, close, 'finance.expenses.claimSent')
              )
            }
          >
            {t('finance.expenses.send')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {employees && (
            <Field label={t('finance.petty.employee')}>
              <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                <option value="">{t('finance.expenses.myself')}</option>
                {employees.map((e) => (
                  <option key={e.value} value={e.value}>
                    {e.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={t('finance.expenses.purpose')} required className={employees ? '' : 'sm:col-span-2'}>
            <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </Field>
        </div>
        <LinesEditor lines={lines} onChange={setLines} />
      </div>
    </Dialog>
  );
}

/* ---------- pay out: issue an advance, reimburse a claim ---------- */

const moneySchema = z.object({
  date: date(),
  method: text(),
  reference: text(),
  bankAccountId: z.string().default('')
});

export function PayOutDialog({
  target,
  onClose
}: {
  /** The advance to issue or the claim to reimburse. */
  target: { kind: 'advance' | 'claim'; id: string; code: string } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const issue = useCommand(financeRepository.issueAdvance);
  const pay = useCommand(financeRepository.payClaim);
  const command = target?.kind === 'claim' ? pay : issue;
  // Paid by bank: from the company bank account picked here (the main one unless another is chosen).
  const bank = useBankAccountField();
  return (
    <FormDialog
      key={target?.id ?? 'closed'}
      open={target !== null}
      onClose={onClose}
      schema={moneySchema}
      serverError={command.error}
      busy={command.isPending}
      title={
        target?.kind === 'claim'
          ? t('finance.expenses.payTitle', { code: target.code })
          : t('finance.expenses.issueTitle', { code: target?.code ?? '' })
      }
      submitLabel={t('finance.expenses.payOut')}
      initial={{ date: todayDubai(), method: 'pettyCash', bankAccountId: bank.mainId }}
      fields={[
        { name: 'date', label: t('finance.pay.date'), type: 'date', required: true },
        {
          name: 'method',
          label: t('finance.expenses.method'),
          type: 'select',
          required: true,
          options: expenseMoneyMethods.map((m) => ({ value: m, label: t(`finance.expenses.methods.${m}`) }))
        },
        ...bank.fields.map((fd) => ({
          ...fd,
          required: true,
          showWhen: (v: Record<string, string | string[]>) => v.method === 'bank'
        })),
        { name: 'reference', label: t('finance.expenses.reference'), required: true, full: true }
      ]}
      onSubmit={(v) => {
        if (!target) return;
        const method = v.method as ExpenseMoneyMethod;
        const input = {
          id: target.id,
          date: v.date,
          method,
          reference: v.reference,
          ...(method === 'bank' && v.bankAccountId ? { bankAccountId: v.bankAccountId } : {})
        };
        const done = after(t, onClose, 'finance.expenses.paidOut');
        if (target.kind === 'claim') pay.mutate(input, done);
        else issue.mutate(input, done);
      }}
    />
  );
}

/* ---------- a reason, for rejecting ---------- */

export function NoteDialog({
  open,
  title,
  busy,
  onClose,
  onSubmit
}: {
  open: boolean;
  title: string;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const { t } = useTranslation();
  const schema = z.object({ note: minText(3) });
  return (
    <FormDialog
      key={open ? 'open' : 'closed'}
      open={open}
      onClose={onClose}
      schema={schema}
      busy={busy}
      title={title}
      submitLabel={t('approvals.reject')}
      submitTone="danger"
      fields={[{ name: 'note', label: t('finance.expenses.note'), required: true, full: true }]}
      onSubmit={(v) => onSubmit(v.note)}
    />
  );
}
