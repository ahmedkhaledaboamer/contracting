import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { MinusIcon, PlusIcon } from 'lucide-react';
import type { PaymentMilestone, Quotation, ScheduleChange } from '../../../types/records';
import { scheduleChangeRoles } from '../../../config/scheduleChangeApprovers';
import { usePermission } from '../../../hooks/usePermission';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Textarea } from '../../../components/ui/Input';
import { PercentInput } from '../../../components/ui/NumberInput';
import { FormDialog } from '../../../components/ui/FormDialog';
import { salesRepository } from '../repository';
import { scheduleDecisionSchema } from '../schemas';
import { splitByPercent } from '../../../utils/money';

const statusTone: Record<ScheduleChange['status'], Tone> = {
  accountsPending: 'warning',
  gmPending: 'warning',
  customerPending: 'warning',
  applied: 'success',
  rejected: 'danger'
};

type Decision = { change: ScheduleChange; kind: 'reject' | 'consent' };

/**
 * The quotation's payment schedule and its change requests. Sales proposes; Accounts reviews, the GM approves and
 * Sales records the customer's documented approval. The schedule changes only after the last step.
 */
/** `total` is the quotation total shown above it (it follows a discount being edited); the installments add up to it. */
export function ScheduleChangePanel({
  q,
  locked,
  total: quoteTotal = q.total
}: {
  q: Quotation;
  locked: boolean;
  total?: number;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const propose = useCommand(salesRepository.proposeScheduleChange);
  const review = useCommand(salesRepository.reviewScheduleChange);
  const consent = useCommand(salesRepository.recordScheduleChangeConsent);
  const [draft, setDraft] = useState<PaymentMilestone[] | null>(null);
  const [reason, setReason] = useState('');
  const [deciding, setDeciding] = useState<Decision | null>(null);

  const money = (v: number) => f.money(v);
  const changes = q.scheduleChanges ?? [];
  const open = changes.find((c) => c.status !== 'applied' && c.status !== 'rejected');
  const mayPropose = Boolean(role && scheduleChangeRoles.propose.includes(role));
  const proposeBlocked = !mayPropose
    ? t('quotes.schedule.salesOnly')
    : locked
      ? t('quotes.schedule.locked')
      : open
        ? t('quotes.schedule.openChange')
        : undefined;
  const total = (draft ?? []).reduce((s, m) => s + (Number.isFinite(m.percent) ? m.percent : 0), 0);
  const fail = (error: unknown) => toast.error(errorText(t, error));

  const submit = () => {
    if (!draft) return;
    propose.mutate(
      { id: q.id, schedule: draft, reason },
      {
        onSuccess: () => {
          toast.success(t('quotes.schedule.proposedToast'));
          setDraft(null);
          setReason('');
        },
        onError: fail
      }
    );
  };

  const approve = (change: ScheduleChange) =>
    review.mutate(
      { id: q.id, changeId: change.id, approve: true },
      { onSuccess: () => toast.success(t('quotes.schedule.approvedToast')), onError: fail }
    );

  return (
    <section className="space-y-3 rounded-lg border border-line p-3" aria-label={t('quotes.schedule.title')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold">{t('quotes.schedule.title')}</h3>
        {!draft && (
          <Button
            size="xs"
            disabledReason={proposeBlocked}
            onClick={() => setDraft(structuredClone(q.paymentSchedule))}
          >
            {t('quotes.schedule.propose')}
          </Button>
        )}
      </div>

      <ol className="divide-y divide-line text-xs">
        {q.paymentSchedule.map((m, index, all) => (
          <li key={index} className="flex justify-between gap-3 py-1.5">
            <span className="text-fg-muted">
              {f.number(index + 1)}. {f.l(m.label)} · {f.percent(m.percent)}
            </span>
            <span className="tabular-nums">
              {money(
                splitByPercent(
                  quoteTotal,
                  all.map((x) => x.percent)
                )[index]
              )}
            </span>
          </li>
        ))}
      </ol>

      {draft && (
        <div className="space-y-2 rounded-lg bg-surface-2/60 p-3">
          {draft.map((m, index) => (
            <div key={index} className="grid grid-cols-[1fr_110px_auto] items-end gap-2">
              <Field label={t('quotes.schedule.installment')} htmlFor={`sc-label-${index}`}>
                <Input
                  id={`sc-label-${index}`}
                  value={f.l(m.label)}
                  onChange={(e) =>
                    setDraft(
                      draft.map((x, i) =>
                        i === index ? { ...x, label: { en: e.target.value, ar: e.target.value } } : x
                      )
                    )
                  }
                />
              </Field>
              <Field label={t('quotes.schedule.percent')} htmlFor={`sc-percent-${index}`}>
                <PercentInput
                  id={`sc-percent-${index}`}
                  min={0}
                  max={100}
                  step={1}
                  value={String(m.percent)}
                  onChange={(value) =>
                    setDraft(draft.map((x, i) => (i === index ? { ...x, percent: Number(value) || 0 } : x)))
                  }
                />
              </Field>
              <Button
                size="sm"
                variant="ghost"
                icon={<MinusIcon />}
                aria-label={t('quotes.schedule.removeLine')}
                disabled={draft.length <= 1}
                onClick={() => setDraft(draft.filter((_, i) => i !== index))}
              />
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <Button
              size="xs"
              variant="ghost"
              icon={<PlusIcon />}
              onClick={() => setDraft([...draft, { label: { en: '', ar: '' }, percent: 0 }])}
            >
              {t('quotes.schedule.addLine')}
            </Button>
            <span className={cn('tabular-nums', Math.abs(total - 100) > 0.001 ? 'text-danger' : 'text-success')}>
              {t('quotes.schedule.total', { value: f.percent(total, 1) })}
            </span>
          </div>
          <Field label={t('quotes.schedule.reason')} htmlFor="sc-reason" required>
            <Textarea id="sc-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button size="xs" variant="ghost" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="xs"
              variant="primary"
              loading={propose.isPending}
              disabledReason={
                Math.abs(total - 100) > 0.001
                  ? t('quotes.schedule.totalRule')
                  : !reason.trim()
                    ? t('quotes.schedule.reasonRequired')
                    : undefined
              }
              onClick={submit}
            >
              {t('quotes.schedule.send')}
            </Button>
          </div>
        </div>
      )}

      {changes.map((change) => {
        const stage =
          change.status === 'accountsPending'
            ? 'accounts'
            : change.status === 'gmPending'
              ? 'gm'
              : change.status === 'customerPending'
                ? 'customer'
                : undefined;
        const mine = change.proposedBy === user.id;
        const mayAct =
          Boolean(stage && role && scheduleChangeRoles[stage].includes(role)) && !(stage !== 'customer' && mine);
        const notYours = mayAct ? undefined : t('quotes.schedule.wrongApprover');
        return (
          <div key={change.id} className="space-y-2 border-t border-line pt-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                <span className="font-mono">{change.code}</span> · {f.l(employeeById(change.proposedBy)?.name)} ·{' '}
                {f.date(change.proposedAt)}
              </span>
              <Badge tone={statusTone[change.status]} dot>
                {t(`quotes.schedule.status.${change.status}`)}
              </Badge>
            </div>
            <p className="text-fg-muted">
              {change.proposed.map((m) => `${f.l(m.label)} ${f.percent(m.percent)}`).join(' · ')}
            </p>
            <p className="text-fg-subtle">
              {t('quotes.schedule.reason')}: {change.reason}
            </p>
            <ol className="flex flex-wrap gap-2" aria-label={t('quotes.schedule.chain')}>
              {change.steps.map((step, index) => (
                <li
                  key={step.stage}
                  title={step.comment}
                  className={cn(
                    'rounded-md border px-2 py-1',
                    step.status === 'approved' && 'border-success/40 bg-success-soft text-success',
                    step.status === 'rejected' && 'border-danger/40 bg-danger-soft text-danger',
                    step.status === 'pending' && 'border-line text-fg-subtle'
                  )}
                >
                  {f.number(index + 1)}. {t(`quotes.schedule.stage.${step.stage}`)}
                  {step.by && ` · ${f.l(employeeById(step.by)?.name)}`}
                  {step.comment && ` · ${step.comment}`}
                </li>
              ))}
            </ol>
            {stage && (
              <div className="flex flex-wrap gap-2">
                {stage === 'customer' ? (
                  <Button
                    size="xs"
                    variant="primary"
                    disabledReason={notYours}
                    onClick={() => setDeciding({ change, kind: 'consent' })}
                  >
                    {t('quotes.schedule.recordConsent')}
                  </Button>
                ) : (
                  <>
                    <Button
                      size="xs"
                      variant="primary"
                      loading={review.pendingInputs.some((x) => x.changeId === change.id)}
                      disabledReason={notYours}
                      onClick={() => approve(change)}
                    >
                      {t(`quotes.schedule.approve.${stage}`)}
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabledReason={notYours}
                      onClick={() => setDeciding({ change, kind: 'reject' })}
                    >
                      {t('approvals.reject')}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      <FormDialog
        key={deciding ? `${deciding.change.id}-${deciding.kind}` : 'none'}
        schema={scheduleDecisionSchema}
        serverError={deciding?.kind === 'consent' ? consent.error : review.error}
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding?.kind === 'consent' ? t('quotes.schedule.recordConsent') : t('quotes.schedule.rejectTitle')}
        description={deciding?.change.code}
        submitLabel={deciding?.kind === 'consent' ? t('common.save') : t('approvals.reject')}
        busy={review.isPending || consent.isPending}
        fields={[
          {
            name: 'comment',
            label: deciding?.kind === 'consent' ? t('quotes.schedule.evidence') : t('approvals.comment'),
            hint: deciding?.kind === 'consent' ? t('quotes.schedule.evidenceHint') : undefined,
            type: 'textarea',
            required: true,
            full: true
          }
        ]}
        onSubmit={({ comment }) => {
          if (!deciding) return;
          const done = {
            onSuccess: () => {
              toast.success(
                t(deciding.kind === 'consent' ? 'quotes.schedule.appliedToast' : 'quotes.schedule.rejectedToast')
              );
              setDeciding(null);
            },
            onError: fail
          };
          if (deciding.kind === 'consent')
            consent.mutate({ id: q.id, changeId: deciding.change.id, evidence: comment }, done);
          else review.mutate({ id: q.id, changeId: deciding.change.id, approve: false, comment }, done);
        }}
      />
    </section>
  );
}
