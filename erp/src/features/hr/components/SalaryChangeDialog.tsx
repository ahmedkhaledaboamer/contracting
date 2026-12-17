import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { payMethods, type EmployeeProfile, type PayComponent, type PayMethod } from '../../../types/backoffice';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { usePayrollRuns } from '../../backoffice/api';
import { hrRepository } from '../repository';
import { monthOptions } from '../payUi';

interface Component {
  en: string;
  ar: string;
  type: PayComponent['type'];
  nature: PayComponent['nature'];
  amount: string;
}
interface Part {
  method: PayMethod;
  kind: 'fixed' | 'percent';
  value: string;
}

/** HR-01 / HR-02: proposes an employee's pay from a month on, and how it is paid; the GM or CEO approves it. */
export function SalaryChangeDialog({
  profile,
  name,
  onClose
}: {
  profile: EmployeeProfile;
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const save = useCommand(hrRepository.setSalary);
  const runs = usePayrollRuns();
  const months = monthOptions(runs.data);
  const [basic, setBasic] = useState(String(profile.basic));
  const [allowances, setAllowances] = useState(String(profile.allowances));
  const [effective, setEffective] = useState('');
  const [reason, setReason] = useState('');
  const [components, setComponents] = useState<Component[]>(
    (profile.components ?? []).map((c) => ({
      en: c.name.en,
      ar: c.name.ar,
      type: c.type,
      nature: c.nature,
      amount: String(c.amount)
    }))
  );
  const [main, setMain] = useState<PayMethod | ''>(profile.paySplit?.main ?? '');
  const [parts, setParts] = useState<Part[]>(
    (profile.paySplit?.parts ?? []).map((p) => ({ ...p, value: String(p.value) }))
  );
  const earns = components.some((c) => c.type === 'earning');
  const setComponent = (i: number, patch: Partial<Component>) =>
    setComponents((list) => list.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  const setPart = (i: number, patch: Partial<Part>) =>
    setParts((list) => list.map((p, n) => (n === i ? { ...p, ...patch } : p)));

  const submit = () =>
    save.mutate(
      {
        id: profile.employeeId,
        basic: Number(basic) || 0,
        allowances: Number(allowances) || 0,
        effective: effective || months[0]?.value,
        reason,
        components: components.map((c) => ({
          name: { en: c.en, ar: c.ar },
          type: c.type,
          nature: c.nature,
          amount: Number(c.amount) || 0
        })),
        split: main ? { main, parts: parts.map((p) => ({ ...p, value: Number(p.value) || 0 })) } : null
      },
      {
        onSuccess: () => {
          toast.success(t('hr.pay.sentForApproval'));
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
      title={`${t('hr.pay.change')} · ${name}`}
      description={t('hr.pay.changeHint')}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" size="sm" loading={save.isPending} onClick={submit}>
            {t('hr.pay.sendForApproval')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('finance.payroll.basic')} htmlFor="sal-basic" required>
            <AmountInput id="sal-basic" value={basic} onChange={setBasic} />
          </Field>
          <Field
            label={t('finance.payroll.allowances')}
            htmlFor="sal-allowances"
            hint={earns ? t('hr.pay.allowancesFromComponents') : undefined}
          >
            <AmountInput id="sal-allowances" value={allowances} onChange={setAllowances} disabled={earns} />
          </Field>
          <Field label={t('hr.pay.from')} htmlFor="sal-from" required>
            <Select id="sal-from" value={effective || months[0]?.value} onChange={(e) => setEffective(e.target.value)}>
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <section className="space-y-2">
          <p className="text-[13px] font-semibold">{t('hr.pay.components')}</p>
          {components.map((c, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto_auto_7rem_auto]">
              <Input
                aria-label={t('hr.pay.nameEn')}
                placeholder={t('hr.pay.nameEn')}
                value={c.en}
                onChange={(e) => setComponent(i, { en: e.target.value })}
              />
              <Input
                aria-label={t('hr.pay.nameAr')}
                placeholder={t('hr.pay.nameAr')}
                dir="rtl"
                value={c.ar}
                onChange={(e) => setComponent(i, { ar: e.target.value })}
              />
              <Select
                aria-label={t('hr.pay.type')}
                value={c.type}
                onChange={(e) => setComponent(i, { type: e.target.value as Component['type'] })}
              >
                {(['earning', 'deduction'] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`hr.pay.itemType.${v}`)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label={t('hr.pay.nature')}
                value={c.nature}
                onChange={(e) => setComponent(i, { nature: e.target.value as Component['nature'] })}
              >
                {(['fixed', 'variable'] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`hr.pay.natures.${v}`)}
                  </option>
                ))}
              </Select>
              <AmountInput
                aria-label={t('hr.pay.amount')}
                value={c.amount}
                onChange={(v) => setComponent(i, { amount: v })}
              />
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('hr.pay.remove')}
                icon={<Trash2Icon />}
                onClick={() => setComponents((list) => list.filter((_, n) => n !== i))}
              />
            </div>
          ))}
          <Button
            size="xs"
            icon={<PlusIcon />}
            onClick={() =>
              setComponents((list) => [...list, { en: '', ar: '', type: 'earning', nature: 'fixed', amount: '' }])
            }
          >
            {t('hr.pay.addComponent')}
          </Button>
        </section>

        <section className="space-y-2">
          <p className="text-[13px] font-semibold">{t('hr.pay.payment')}</p>
          <Field label={t('hr.pay.mainMethod')} htmlFor="sal-main" hint={t('hr.pay.mainMethodHint')}>
            <Select id="sal-main" value={main} onChange={(e) => setMain(e.target.value as PayMethod | '')}>
              <option value="">{t('hr.pay.usual')}</option>
              {payMethods.map((m) => (
                <option key={m} value={m}>
                  {t(`hr.pay.method.${m}`)}
                </option>
              ))}
            </Select>
          </Field>
          {main &&
            parts.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_7rem_auto] gap-2">
                <Select
                  aria-label={t('finance.payroll.methodLabel')}
                  value={p.method}
                  onChange={(e) => setPart(i, { method: e.target.value as PayMethod })}
                >
                  {payMethods.map((m) => (
                    <option key={m} value={m}>
                      {t(`hr.pay.method.${m}`)}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label={t('hr.pay.partKind')}
                  value={p.kind}
                  onChange={(e) => setPart(i, { kind: e.target.value as Part['kind'] })}
                >
                  {(['fixed', 'percent'] as const).map((v) => (
                    <option key={v} value={v}>
                      {t(`hr.pay.partKinds.${v}`)}
                    </option>
                  ))}
                </Select>
                <AmountInput
                  aria-label={t('hr.pay.amount')}
                  value={p.value}
                  onChange={(value) => setPart(i, { value })}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t('hr.pay.remove')}
                  icon={<Trash2Icon />}
                  onClick={() => setParts((list) => list.filter((_, n) => n !== i))}
                />
              </div>
            ))}
          {main && (
            <Button
              size="xs"
              icon={<PlusIcon />}
              onClick={() => setParts((list) => [...list, { method: 'cash', kind: 'fixed', value: '' }])}
            >
              {t('hr.pay.addPart')}
            </Button>
          )}
        </section>

        <Field label={t('hr.pay.reason')} htmlFor="sal-reason">
          <Textarea id="sal-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
