import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FilePenLineIcon, GitPullRequestIcon } from 'lucide-react';
import type { Project, Variation } from '../../../types/operations';
import { variationApprovers } from '../../../config/variationApprovers';
import { usePermission } from '../../../hooks/usePermission';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { projectsRepository } from '../repository';
import { variationDecisionSchema, variationSchema } from '../schemas';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { VariationBoqEditor } from './VariationBoqEditor';
import { boqDraftOf, boqInput, emptyBoqDraft } from './variationBoq';

type Stage = Variation['steps'][number]['stage'];

const statusTone: Record<Variation['status'], Tone> = {
  draft: 'neutral',
  gmPending: 'warning',
  accountsPending: 'warning',
  salesPending: 'warning',
  customerPending: 'warning',
  approved: 'success',
  rejected: 'danger'
};

/**
 * Change orders on a project. A financial change needs the GM; a payment-schedule change then goes to Accounts,
 * Sales and a documented customer approval. Contract value, budget and schedule change only once fully approved.
 */
export function VariationsTab({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, can, canSeeCost } = usePermission();
  const employeeById = useEmployeeById();
  const create = useCommand(projectsRepository.createVariation);
  const update = useCommand(projectsRepository.updateVariation);
  const review = useCommand(projectsRepository.reviewVariation);
  /** The form is open for a new variation (null) or to revise one. */
  const [editing, setEditing] = useState<Variation | null | undefined>(undefined);
  const [boq, setBoq] = useState(emptyBoqDraft);
  const edit = (variation: Variation | null) => {
    setBoq(variation ? boqDraftOf(variation) : emptyBoqDraft);
    setEditing(variation);
  };
  const [deciding, setDeciding] = useState<{ variation: Variation; stage: Stage; approve: boolean } | null>(null);
  const canRaise = can('projects', 'edit');
  // Each variation shows all its details in place; `?open=<id or code>` (from an approval notification) brings it into
  // view and marks it.
  const [openId, setOpen] = useRecordParam();
  const opened = p.variations.find((v) => v.id === openId || v.code === openId);
  useEffect(() => {
    if (opened) document.getElementById(`variation-${opened.id}`)?.scrollIntoView({ block: 'center' });
  }, [opened]);

  const scheduleFor = (change: 'no' | 'equal' | 'spread') => {
    // Approved increases are billed on their own and are not part of the schedule.
    const terms = p.paymentTerms.filter((term) => term.amount === undefined);
    const count = terms.length;
    return change === 'equal' && count > 0
      ? terms.map((term, index) => ({
          label: term.label,
          percent: Math.floor(100 / count) + (index === 0 ? 100 % count : 0)
        }))
      : undefined;
  };

  const decide = (variation: Variation, stage: Stage, approve: boolean, comment?: string) =>
    review.mutate(
      { id: p.id, variationId: variation.id, stage, approve, comment },
      {
        onSuccess: () => {
          setDeciding(null);
          toast.success(t(approve ? 'projects.variation.approvedToast' : 'projects.variation.rejectedToast'));
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  return (
    <Card>
      <CardHeader
        title={t('projects.variation.title')}
        subtitle={t('projects.variation.subtitle')}
        action={
          <Button
            size="xs"
            variant="primary"
            disabledReason={canRaise ? undefined : t('common.noPermission')}
            onClick={() => edit(null)}
          >
            {t('projects.variation.new')}
          </Button>
        }
      />
      {p.variations.length === 0 ? (
        <EmptyState
          icon={GitPullRequestIcon}
          title={t('projects.variation.emptyTitle')}
          description={t('projects.variation.emptyBody')}
        />
      ) : (
        <div className="divide-y divide-line">
          {p.variations.map((variation) => {
            const next = variation.steps.find((step) => step.status === 'pending');
            const open = variation.status !== 'approved' && variation.status !== 'rejected';
            const mayDecide = next && role ? variationApprovers[next.stage].includes(role) : false;
            const notYours = mayDecide ? undefined : t('projects.variation.wrongApprover');
            const busy = review.pendingInputs.some((input) => input.variationId === variation.id);
            return (
              <div
                key={variation.id}
                id={`variation-${variation.id}`}
                aria-current={opened?.id === variation.id ? 'true' : undefined}
                className={cn(
                  'space-y-3 px-5 py-4 text-sm',
                  opened?.id === variation.id && 'bg-primary-soft/40 ring-2 ring-inset ring-accent/40'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    <button
                      type="button"
                      className="font-mono hover:text-accent hover:underline"
                      onClick={() => setOpen(opened?.id === variation.id ? null : variation.id)}
                    >
                      {variation.code}
                    </button>{' '}
                    · {f.l(variation.description)}
                    <span className="ms-2 text-xs text-fg-subtle">v{f.number(variation.version)}</span>
                  </span>
                  <Badge tone={statusTone[variation.status]} dot>
                    {t(`projects.variation.status.${variation.status}`)}
                  </Badge>
                </div>

                <dl className="grid gap-2 text-xs sm:grid-cols-4">
                  <div hidden={!canSeeCost}>
                    <dt className="text-fg-subtle">{t('projects.variation.contractEffect')}</dt>
                    <dd className="tabular-nums">
                      {variation.costImpact > 0 ? '+' : ''}
                      {f.money(variation.costImpact)}
                      {open && variation.costImpact !== 0 && (
                        <span className="block text-fg-subtle">
                          {t('projects.variation.valueAfter', {
                            value: f.money(p.value + variation.costImpact)
                          })}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div hidden={!canSeeCost}>
                    <dt className="text-fg-subtle">{t('projects.variation.budgetEffect')}</dt>
                    <dd className="tabular-nums">{f.money(Math.max(0, variation.costImpact))}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-subtle">{t('projects.variation.time')}</dt>
                    <dd>{t('common.daysValue', { n: f.number(variation.timeImpactDays) })}</dd>
                  </div>
                  <div hidden={!canSeeCost}>
                    <dt className="text-fg-subtle">{t('projects.variation.paymentSchedule')}</dt>
                    <dd>
                      {variation.paymentSchedule
                        ? variation.paymentSchedule.map((m) => `${f.l(m.label)} ${f.percent(m.percent)}`).join(' · ')
                        : t(`projects.variation.${variation.spread ? 'spreadSchedule' : 'noScheduleChange'}`)}
                    </dd>
                  </div>
                </dl>

                {variation.boqLines && variation.boqLines.length > 0 && (
                  <div className="text-xs">
                    <p className="text-fg-subtle">{t('projects.variation.boqTitle')}</p>
                    <ul>
                      {variation.boqLines.map((l) => (
                        <li key={l.boqItemId ?? l.model}>
                          {f.l(l.name)} <span className="font-mono text-fg-subtle">{l.model}</span>:{' '}
                          <span className="tabular-nums">
                            {t('projects.variation.boqChange', { from: f.number(l.from), to: f.number(l.qty) })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {variation.steps.length > 0 && (
                  <ol className="flex flex-wrap gap-2" aria-label={t('projects.variation.chain')}>
                    {variation.steps.map((step, index) => (
                      <li
                        key={step.stage}
                        className={cn(
                          'rounded-md border px-2 py-1 text-xs',
                          step.status === 'approved' && 'border-success/40 bg-success-soft text-success',
                          step.status === 'rejected' && 'border-danger/40 bg-danger-soft text-danger',
                          step.status === 'pending' && 'border-line text-fg-subtle'
                        )}
                        title={step.comment}
                      >
                        {f.number(index + 1)}. {t(`projects.variation.stage.${step.stage}`)}
                        {step.by && ` · ${f.l(employeeById(step.by)?.name)}`}
                        {step.at && ` · ${f.date(step.at)}`}
                        {step.comment && ` · ${step.comment}`}
                      </li>
                    ))}
                  </ol>
                )}

                <div className="flex flex-wrap gap-2">
                  {open && next && (
                    <>
                      <Button
                        size="xs"
                        variant="primary"
                        loading={busy}
                        disabledReason={notYours}
                        onClick={() =>
                          next.stage === 'customer'
                            ? setDeciding({ variation, stage: next.stage, approve: true })
                            : decide(variation, next.stage, true)
                        }
                      >
                        {t(`projects.variation.approve.${next.stage}`)}
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={busy}
                        disabledReason={notYours}
                        onClick={() => setDeciding({ variation, stage: next.stage, approve: false })}
                      >
                        {t('approvals.reject')}
                      </Button>
                    </>
                  )}
                  {open && (
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<FilePenLineIcon />}
                      disabledReason={canRaise ? undefined : t('common.noPermission')}
                      onClick={() => edit(variation)}
                    >
                      {t('projects.variation.revise')}
                    </Button>
                  )}
                </div>

                {variation.history.length > 0 && (
                  <details className="text-xs text-fg-subtle">
                    <summary className="cursor-pointer">
                      {t('projects.variation.history', { n: f.number(variation.history.length) })}
                    </summary>
                    <ul className="mt-2 space-y-1">
                      {variation.history.map((h) => (
                        <li key={h.version}>
                          v{f.number(h.version)} · {f.l(h.description)} · {f.money(h.costImpact)} ·{' '}
                          {t('common.daysValue', { n: f.number(h.timeImpactDays) })} · {f.date(h.changedAt)} ·{' '}
                          {f.l(employeeById(h.changedBy)?.name)}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            );
          })}
        </div>
      )}

      {p.boqRevisions && p.boqRevisions.length > 0 && (
        <details className="border-t border-line px-5 py-4 text-xs">
          <summary className="cursor-pointer font-medium">
            {t('projects.variation.boqVersions', { n: f.number(p.boqRevisions.length + 1) })}
          </summary>
          {p.boqRevisions.map((r) => (
            <details key={r.version} className="mt-2">
              <summary className="cursor-pointer text-fg-subtle">
                {t('projects.variation.boqBefore', { n: f.number(r.version), code: r.variationCode })} · {f.date(r.at)}{' '}
                · {f.l(employeeById(r.by)?.name)}
              </summary>
              <ul className="mt-1 ps-4">
                {r.items.map((i) => (
                  <li key={i.id}>
                    {f.l(i.name)} <span className="font-mono text-fg-subtle">{i.model}</span> × {f.number(i.qty)}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </details>
      )}

      <FormDialog
        key={editing?.id ?? 'new'}
        size="lg"
        schema={variationSchema}
        serverError={editing ? update.error : create.error}
        initial={
          editing
            ? {
                description: f.l(editing.description),
                costImpact: String(editing.costImpact),
                budgetImpact: editing.budgetImpact === undefined ? '' : String(editing.budgetImpact),
                timeImpactDays: String(editing.timeImpactDays),
                scheduleChange: editing.paymentSchedule ? 'equal' : editing.spread ? 'spread' : 'no'
              }
            : { scheduleChange: 'no' }
        }
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        title={editing ? t('projects.variation.reviseTitle', { code: editing.code }) : t('projects.variation.new')}
        description={editing ? t('projects.variation.reviseHint') : undefined}
        submitLabel={editing ? t('common.save') : t('common.add')}
        busy={create.isPending || update.isPending}
        fields={[
          { name: 'description', label: t('projects.variation.description'), required: true, full: true },
          { name: 'costImpact', label: t('projects.variation.cost'), type: 'amount', required: true },
          {
            name: 'budgetImpact',
            label: t('projects.variation.budgetImpact'),
            hint: t('projects.variation.budgetImpactHint')
          },
          { name: 'timeImpactDays', label: t('projects.variation.time'), type: 'quantity', required: true },
          {
            name: 'scheduleChange',
            label: t('projects.variation.paymentSchedule'),
            type: 'select',
            options: [
              { value: 'no', label: t('projects.variation.noScheduleChange') },
              { value: 'equal', label: t('projects.variation.equalSchedule') },
              { value: 'spread', label: t('projects.variation.spreadSchedule') }
            ],
            full: true
          }
        ]}
        onSubmit={({ scheduleChange, budgetImpact: budgetText, ...rest }) => {
          const value = { ...rest, ...(budgetText === '' ? {} : { budgetImpact: Number(budgetText) }) };
          const paymentSchedule = scheduleFor(scheduleChange);
          const spread = scheduleChange === 'spread';
          const done = {
            onSuccess: () => setEditing(undefined),
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          const boqLines = boqInput(boq, p.boqItems);
          if (editing)
            update.mutate({ id: p.id, variationId: editing.id, ...value, paymentSchedule, spread, boqLines }, done);
          else create.mutate({ id: p.id, ...value, paymentSchedule, spread, boqLines }, done);
        }}
      >
        <VariationBoqEditor p={p} draft={boq} onChange={setBoq} />
      </FormDialog>

      <FormDialog
        key={deciding ? `${deciding.variation.id}-${deciding.stage}-${String(deciding.approve)}` : 'none'}
        schema={variationDecisionSchema}
        serverError={review.error}
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding?.approve ? t('projects.variation.approve.customer') : t('projects.variation.rejectTitle')}
        description={deciding?.variation.code}
        submitLabel={deciding?.approve ? t('approvals.approve') : t('approvals.reject')}
        busy={review.isPending}
        fields={[
          {
            name: 'comment',
            label: deciding?.approve ? t('projects.variation.customerRef') : t('approvals.comment'),
            type: 'textarea',
            required: true
          }
        ]}
        onSubmit={({ comment }) => deciding && decide(deciding.variation, deciding.stage, deciding.approve, comment)}
      />
    </Card>
  );
}
