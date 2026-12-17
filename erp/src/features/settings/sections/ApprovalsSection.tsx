import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowRightIcon, PlusIcon, RotateCcwIcon, SaveIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { PercentInput } from '../../../components/ui/NumberInput';
import { defaultPaymentSchedule } from '../../../config/settingsDefaults';
import { useSettings } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { roles } from '../../../lib/permissions';
import type { PaymentMilestone } from '../../../types/records';
import { insightsRepository } from '../../insights/repository';
import { approvalChains, type ChainActor, type ChainStep } from '../approvalChains';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { ApprovalLimitsCard } from '../components/ApprovalLimitsCard';
import { ApprovalPolicyCard } from '../components/ApprovalPolicyCard';
import { SettingsCard } from '../components/SettingsCard';
import { scheduleError, scheduleTotal } from '../opsRules';

/** Settings › Approvals: every approval chain (fixed by the proposal) and the default payment schedule. */
export default function ApprovalsSection() {
  return (
    <div className="space-y-6">
      <PaymentScheduleCard />
      <ApprovalLimitsCard />
      <ApprovalPolicyCard />
      <ApprovalChainsCard />
    </div>
  );
}

function ActorChip({ actor, tone = 'approver' }: { actor: ChainActor; tone?: 'approver' | 'from' }) {
  const { t } = useTranslation();
  const f = useFormat();
  const role = roles.find((r) => r.id === actor);
  const label = role ? f.l(role.label) : t(`settings.approvals.actor.${actor}`);
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-medium',
        tone === 'from' ? 'border-line text-fg-muted' : 'border-accent/30 bg-primary-soft text-accent'
      )}
    >
      {label}
    </span>
  );
}

function Step({ step }: { step: ChainStep }) {
  const { t } = useTranslation();
  const actors = Array.isArray(step) ? step : [step];
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {actors.map((actor, i) => (
        <Fragment key={actor}>
          {i > 0 && <span className="text-xs text-fg-subtle">{t('settings.approvals.or')}</span>}
          <ActorChip actor={actor} />
        </Fragment>
      ))}
    </span>
  );
}

function ApprovalChainsCard() {
  const { t } = useTranslation();
  return (
    <SettingsCard
      title={t('settings.approvals.chains.title')}
      description={t('settings.approvals.chains.description')}
      actions={
        <Badge tone="info" dot>
          {t('settings.approvals.chains.fixed')}
        </Badge>
      }
    >
      <ul className="divide-y divide-line" aria-label={t('settings.approvals.chains.title')}>
        {approvalChains.map((chain) => (
          <li key={chain.id} className="grid gap-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[220px_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-medium text-fg">{t(`settings.approvals.chain.${chain.id}.title`)}</p>
              {chain.from && (
                <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-fg-subtle">
                  {t('settings.approvals.startedBy')}
                  {chain.from.map((actor) => (
                    <ActorChip key={actor} actor={actor} tone="from" />
                  ))}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {chain.steps.map((step, i) => (
                  <Fragment key={i}>
                    {i > 0 && <ArrowRightIcon className="size-3.5 text-fg-subtle rtl:rotate-180" aria-hidden />}
                    <Step step={step} />
                  </Fragment>
                ))}
              </div>
              <p className="text-xs text-fg-muted">{t(`settings.approvals.chain.${chain.id}.note`)}</p>
              {chain.segregation && (
                <p className="flex items-start gap-1.5 text-xs text-fg-muted">
                  <ShieldCheckIcon className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                  <span>
                    <span className="font-medium text-fg">{t('settings.approvals.segregation')}: </span>
                    {t(`settings.approvals.chain.${chain.id}.segregation`)}
                  </span>
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded-xl bg-surface-2 px-4 py-3 text-xs text-fg-muted">
        {t('settings.approvals.thresholds')}
      </p>
    </SettingsCard>
  );
}

const sameSchedule = (a: PaymentMilestone[], b: PaymentMilestone[]) =>
  a.length === b.length &&
  a.every((m, i) => m.percent === b[i].percent && m.label.en === b[i].label.en && m.label.ar === b[i].label.ar);

/** A row being edited: the share is kept as typed. */
type DraftRow = { en: string; ar: string; percent: string };

const toDraft = (milestones: PaymentMilestone[]): DraftRow[] =>
  milestones.map((m) => ({ en: m.label.en, ar: m.label.ar, percent: String(m.percent) }));

function PaymentScheduleCard() {
  const { paymentSchedule } = useSettings();
  // Keyed by the saved values, so the form starts again from them after a save.
  return <PaymentScheduleForm key={JSON.stringify(paymentSchedule)} saved={paymentSchedule} />;
}

function PaymentScheduleForm({ saved }: { saved: PaymentMilestone[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const canEdit = mayCall(role, 'insights', 'setPaymentSchedule', false);
  const save = useCommand(insightsRepository.setPaymentSchedule);
  const [draft, setDraft] = useState<DraftRow[]>(() => toDraft(saved));
  const edit = (index: number, change: Partial<DraftRow>) =>
    setDraft((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  const milestones: PaymentMilestone[] = draft.map((row) => ({
    label: { en: row.en.trim(), ar: row.ar.trim() || row.en.trim() },
    percent: Number(row.percent || 0)
  }));
  const total = scheduleTotal(milestones);
  const error = scheduleError(milestones);
  const changed = !sameSchedule(milestones, saved);
  const example = 100_000;

  return (
    <SettingsCard
      title={t('settings.approvals.schedule.title')}
      description={t('settings.approvals.schedule.description')}
      actions={
        canEdit && (
          <>
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcwIcon />}
              disabled={sameSchedule(milestones, defaultPaymentSchedule)}
              onClick={() => setDraft(toDraft(defaultPaymentSchedule))}
            >
              {t('settings.approvals.schedule.reset')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={<SaveIcon />}
              loading={save.isPending}
              disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
              onClick={() =>
                save.mutate(
                  { milestones },
                  {
                    onSuccess: () => toast.success(t('settings.approvals.schedule.saved')),
                    onError: (e) => toast.error(errorText(t, e))
                  }
                )
              }
            >
              {t('common.save')}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-fg-subtle">
              <th scope="col" className="pb-2 text-start font-medium">
                {t('settings.approvals.schedule.installment')}
              </th>
              <th scope="col" className="pb-2 text-start font-medium">
                {t('settings.approvals.schedule.nameEn')}
              </th>
              <th scope="col" className="pb-2 text-start font-medium">
                {t('settings.approvals.schedule.nameAr')}
              </th>
              <th scope="col" className="w-32 pb-2 text-end font-medium">
                {t('settings.approvals.schedule.percent')}
              </th>
              <th scope="col" className="w-40 pb-2 text-end font-medium">
                {t('settings.approvals.schedule.example', { amount: f.money(example) })}
              </th>
              {canEdit && <td className="w-10 pb-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {milestones.map((m, i) => (
              <tr key={i}>
                <th scope="row" className="whitespace-nowrap py-2 pe-3 text-start font-medium">
                  {t('settings.approvals.schedule.installmentN', { n: f.number(i + 1) })}
                </th>
                {(['en', 'ar'] as const).map((lang) => (
                  <td key={lang} className="py-2 pe-3">
                    <Input
                      aria-label={`${t(`settings.approvals.schedule.${lang === 'en' ? 'nameEn' : 'nameAr'}`)} — ${t('settings.approvals.schedule.installmentN', { n: f.number(i + 1) })}`}
                      dir={lang === 'ar' ? 'rtl' : 'ltr'}
                      disabled={!canEdit}
                      value={draft[i][lang]}
                      onChange={(e) => edit(i, { [lang]: e.target.value })}
                      className="h-8"
                    />
                  </td>
                ))}
                <td className="py-2">
                  <PercentInput
                    aria-label={t('settings.approvals.schedule.percentOf', { n: f.number(i + 1) })}
                    min={1}
                    max={100}
                    disabled={!canEdit}
                    value={draft[i].percent}
                    onChange={(percent) => edit(i, { percent })}
                    className="ms-auto h-8 w-24"
                  />
                </td>
                <td className="py-2 text-end tabular-nums text-fg-muted">
                  {f.money(Math.round((example * m.percent) / 100))}
                </td>
                {canEdit && (
                  <td className="py-2 text-end">
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<Trash2Icon />}
                      aria-label={t('settings.approvals.schedule.remove', { n: f.number(i + 1) })}
                      disabled={draft.length === 1}
                      onClick={() => setDraft((rows) => rows.filter((_, k) => k !== i))}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={3} className="pt-3 text-start font-semibold">
                {t('settings.approvals.schedule.total')}
              </th>
              <td
                className={cn(
                  'pt-3 text-end font-semibold tabular-nums',
                  total === 100 ? 'text-success' : 'text-danger'
                )}
                data-testid="schedule-total"
              >
                {f.number(total)}%
              </td>
              <td colSpan={canEdit ? 2 : 1} />
            </tr>
          </tfoot>
        </table>
        {canEdit && (
          <Button
            size="sm"
            variant="ghost"
            icon={<PlusIcon />}
            onClick={() => setDraft((rows) => [...rows, { en: '', ar: '', percent: '' }])}
          >
            {t('settings.approvals.schedule.add')}
          </Button>
        )}
        {error && (
          <p role="alert" className="text-xs text-danger">
            {t(error)}
          </p>
        )}
        <p className="text-xs text-fg-subtle">{t('settings.approvals.schedule.note')}</p>
      </div>
    </SettingsCard>
  );
}
