import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { otherRunKinds, type OtherRunKind, type PayrollRun, type RunItem } from '../../../types/backoffice';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Input, Select } from '../../../components/ui/Input';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { useEmployees } from '../../backoffice/api';
import { hrRepository } from '../repository';
import { todayDay } from '../payUi';

interface Row {
  employeeId: string;
  type: RunItem['type'];
  label: string;
  amount: string;
}

/** HR-12: an exception, bonus, back-pay or final settlement run, until HR submits it. */
export function OtherRunDialog({
  run,
  initial,
  onClose
}: {
  /** The draft to change; none for a new one. */
  run?: PayrollRun;
  initial?: Pick<PayrollRun, 'kind' | 'month' | 'title' | 'entries'>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employees = useEmployees();
  const create = useCommand(hrRepository.createPayrollRun);
  const update = useCommand(hrRepository.updatePayrollRun);
  const from = run ?? initial;
  const [kind, setKind] = useState<OtherRunKind>(from?.kind && from.kind !== 'monthly' ? from.kind : 'bonus');
  const [month, setMonth] = useState(from?.month ?? todayDay().slice(0, 7));
  const [title, setTitle] = useState(from?.title ?? '');
  const [rows, setRows] = useState<Row[]>(
    from?.entries?.flatMap((e) =>
      e.items.map((i) => ({ ...i, employeeId: e.employeeId, amount: String(i.amount) }))
    ) ?? [{ employeeId: '', type: 'earning', label: '', amount: '' }]
  );
  const final = kind === 'final';
  const set = (i: number, patch: Partial<Row>) =>
    setRows((list) => list.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const ready =
    title.trim() &&
    month &&
    rows.length > 0 &&
    rows.every((r) => r.employeeId && r.label.trim() && Number(r.amount) > 0);

  const submit = () => {
    const entries = [...new Set(rows.map((r) => r.employeeId))].map((employeeId) => ({
      employeeId,
      items: rows
        .filter((r) => r.employeeId === employeeId)
        .map((r) => ({ type: r.type, label: r.label, amount: Number(r.amount) }))
    }));
    const after = {
      onSuccess: () => {
        toast.success(t('common.updated'));
        onClose();
      },
      onError: (error: unknown) => toast.error(errorText(t, error))
    };
    const input = { kind, month, title, entries };
    if (run) update.mutate({ id: run.id, ...input }, after);
    else create.mutate(input, after);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={t(run ? 'hr.pay.editRun' : 'hr.pay.newRun')}
      description={t(final ? 'hr.pay.finalHint' : 'hr.pay.runHint')}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={create.isPending || update.isPending}
            disabledReason={ready ? undefined : t('hr.pay.runIncomplete')}
            onClick={submit}
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('hr.pay.type')} htmlFor="run-kind" required>
            <Select
              id="run-kind"
              value={kind}
              disabled={Boolean(from)}
              onChange={(e) => setKind(e.target.value as OtherRunKind)}
            >
              {otherRunKinds
                // A settlement starts from a leaver.
                .filter((k) => k !== 'final' || from?.kind === 'final')
                .map((k) => (
                  <option key={k} value={k}>
                    {t(`hr.pay.kind.${k}`)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t('finance.payroll.month')} htmlFor="run-month" required>
            <Input
              id="run-month"
              type="month"
              value={month}
              disabled={Boolean(from)}
              onChange={(e) => setMonth(e.target.value)}
            />
          </Field>
          <Field label={t('hr.pay.runTitle')} htmlFor="run-title" required>
            <Input id="run-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        </div>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.2fr_auto_1.5fr_7rem_auto]">
              <Select
                aria-label={t('hr.col.employee')}
                value={r.employeeId}
                disabled={final}
                onChange={(e) => set(i, { employeeId: e.target.value })}
              >
                <option value="">{t('hr.col.employee')}</option>
                {(employees.data ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {f.l(e.name)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label={t('hr.pay.type')}
                value={r.type}
                onChange={(e) => set(i, { type: e.target.value as Row['type'] })}
              >
                {(['earning', 'deduction'] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`hr.pay.itemType.${v}`)}
                  </option>
                ))}
              </Select>
              <Input
                aria-label={t('hr.pay.itemLabel')}
                placeholder={t('hr.pay.itemLabel')}
                value={r.label}
                onChange={(e) => set(i, { label: e.target.value })}
              />
              <AmountInput aria-label={t('hr.pay.amount')} value={r.amount} onChange={(v) => set(i, { amount: v })} />
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('hr.pay.remove')}
                icon={<Trash2Icon />}
                onClick={() => setRows((list) => list.filter((_, n) => n !== i))}
              />
            </div>
          ))}
          <Button
            size="xs"
            icon={<PlusIcon />}
            onClick={() =>
              setRows((list) => [
                ...list,
                {
                  employeeId: final ? (from?.entries?.[0]?.employeeId ?? '') : '',
                  type: 'earning',
                  label: '',
                  amount: ''
                }
              ])
            }
          >
            {t('hr.pay.addLine')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
