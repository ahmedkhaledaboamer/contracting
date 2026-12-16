import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import type { PayPolicy } from '../../../types/backoffice';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Field, Input } from '../../../components/ui/Input';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { hrRepository } from '../repository';

const number = (v: string) => Math.max(0, Number(v) || 0);

/** The pay rules HR fills in. They start neutral and say so until HR confirms them. */
export function PayRulesCard({ policy, readOnly }: { policy: PayPolicy; readOnly: boolean }) {
  const { t } = useTranslation();
  const save = useCommand(hrRepository.setPayPolicy);
  const [p, setP] = useState(policy);
  const set = (patch: Partial<PayPolicy>) => setP((now) => ({ ...now, ...patch }));
  const toggle = (key: 'confirmed' | 'loansEnabled' | 'leaveEncash' | 'eosEnabled'): ReactNode => (
    <label key={key} className="flex items-start gap-2 text-[13px]">
      <input
        type="checkbox"
        className="mt-0.5"
        checked={p[key]}
        disabled={readOnly}
        onChange={(e) => set({ [key]: e.target.checked })}
      />
      <span>{t(`hr.pay.rules.${key}`)}</span>
    </label>
  );
  return (
    <Card>
      <CardHeader title={t('hr.pay.tabs.rules')} subtitle={p.confirmed ? t('hr.pay.rules.isConfirmed') : undefined} />
      <div className="max-w-3xl space-y-5 px-5 pb-5">
        {!policy.confirmed && (
          <p className="rounded-lg border border-line bg-surface-2 p-3 text-[13px] text-warning">
            {t('hr.pay.rules.notConfirmed')}
          </p>
        )}
        <section className="space-y-2">
          <p className="text-[13px] font-semibold">{t('hr.pay.rules.types')}</p>
          <p className="text-xs text-fg-subtle">{t('hr.pay.rules.typesHint')}</p>
          {p.deductionTypes.map((x, i) => {
            const change = (patch: { en?: string; ar?: string }) =>
              set({
                deductionTypes: p.deductionTypes.map((y, n) => (n === i ? { ...y, name: { ...y.name, ...patch } } : y))
              });
            return (
              <div key={x.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <Input
                  aria-label={t('hr.pay.nameEn')}
                  value={x.name.en}
                  disabled={readOnly}
                  onChange={(e) => change({ en: e.target.value })}
                />
                <Input
                  aria-label={t('hr.pay.nameAr')}
                  dir="rtl"
                  value={x.name.ar}
                  disabled={readOnly}
                  onChange={(e) => change({ ar: e.target.value })}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={readOnly}
                  aria-label={t('hr.pay.remove')}
                  icon={<Trash2Icon />}
                  onClick={() => set({ deductionTypes: p.deductionTypes.filter((_, n) => n !== i) })}
                />
              </div>
            );
          })}
          <Button
            size="xs"
            icon={<PlusIcon />}
            disabled={readOnly}
            onClick={() =>
              set({
                deductionTypes: [
                  ...p.deductionTypes,
                  { id: `type-${Date.now().toString(36)}`, name: { en: '', ar: '' } }
                ]
              })
            }
          >
            {t('hr.pay.addLine')}
          </Button>
        </section>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('hr.pay.rules.cap')} htmlFor="rule-cap" hint={t('hr.pay.rules.capHint')}>
            <Input
              id="rule-cap"
              type="number"
              min={0}
              max={100}
              value={p.deductionCapPercent}
              disabled={readOnly}
              onChange={(e) => set({ deductionCapPercent: number(e.target.value) })}
            />
          </Field>
          <Field label={t('hr.pay.rules.loanMonths')} htmlFor="rule-months" hint={t('hr.pay.rules.loanMonthsHint')}>
            <Input
              id="rule-months"
              type="number"
              min={0}
              max={120}
              value={p.loanMaxMonths}
              disabled={readOnly}
              onChange={(e) => set({ loanMaxMonths: Math.round(number(e.target.value)) })}
            />
          </Field>
        </div>
        <Field label={t('hr.pay.rules.fleetCostBy')} htmlFor="rule-fleet" hint={t('hr.pay.rules.fleetCostByHint')}>
          <select
            id="rule-fleet"
            className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-[13px]"
            value={p.fleetCostBy}
            disabled={readOnly}
            onChange={(e) => set({ fleetCostBy: e.target.value === 'project' ? 'project' : 'department' })}
          >
            <option value="department">{t('hrFleet.costs.by.department')}</option>
            <option value="project">{t('hrFleet.costs.by.project')}</option>
          </select>
        </Field>
        {toggle('loansEnabled')}
        {toggle('leaveEncash')}
        {toggle('eosEnabled')}
        {p.eosEnabled && (
          <section className="space-y-2">
            <p className="text-xs text-fg-subtle">{t('hr.pay.rules.bandsHint')}</p>
            {p.eosBands.map((b, i) => {
              const last = i === p.eosBands.length - 1;
              const change = (patch: Partial<PayPolicy['eosBands'][number]>) =>
                set({ eosBands: p.eosBands.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  <Field label={t('hr.pay.rules.upTo')} htmlFor={`band-${i}`}>
                    <Input
                      id={`band-${i}`}
                      type="number"
                      min={0}
                      value={last ? '' : (b.upTo ?? '')}
                      placeholder={last ? t('hr.pay.rules.noEnd') : undefined}
                      disabled={readOnly || last}
                      onChange={(e) => change({ upTo: number(e.target.value) })}
                    />
                  </Field>
                  <Field label={t('hr.pay.rules.days')} htmlFor={`days-${i}`}>
                    <Input
                      id={`days-${i}`}
                      type="number"
                      min={0}
                      value={b.days}
                      disabled={readOnly}
                      onChange={(e) => change({ days: number(e.target.value) })}
                    />
                  </Field>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={readOnly}
                    aria-label={t('hr.pay.remove')}
                    icon={<Trash2Icon />}
                    onClick={() => set({ eosBands: p.eosBands.filter((_, n) => n !== i) })}
                  />
                </div>
              );
            })}
            <Button
              size="xs"
              icon={<PlusIcon />}
              disabled={readOnly}
              onClick={() => set({ eosBands: [...p.eosBands, { upTo: null, days: 0 }] })}
            >
              {t('hr.pay.rules.addBand')}
            </Button>
          </section>
        )}
        {toggle('confirmed')}
        {!readOnly && (
          <Button
            variant="primary"
            size="sm"
            loading={save.isPending}
            onClick={() =>
              save.mutate(p, {
                onSuccess: () => toast.success(t('common.updated')),
                onError: (error) => toast.error(errorText(t, error))
              })
            }
          >
            {t('common.save')}
          </Button>
        )}
      </div>
    </Card>
  );
}
