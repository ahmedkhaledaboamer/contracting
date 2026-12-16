import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, SendIcon, XIcon } from 'lucide-react';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field, Select, Textarea } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useEmployeeName } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { LIMIT_KINDS, type ApprovalLimitSet, type LimitKind } from '../../../lib/accessRules';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { limitKeys, securityRepository, type LimitChange, type LimitReview } from '../../security/repository';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { SettingsCard } from './SettingsCard';

/** Settings › Approvals › limits (ROL-06): empty until set, changed by the CEO and GM together. */
export function ApprovalLimitsCard() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canRead = mayCall(role, 'security', 'approvalLimits', true);
  const review = useQuery({
    queryKey: limitKeys.all,
    queryFn: ({ signal }) => securityRepository.approvalLimits(undefined, signal),
    enabled: canRead
  });
  if (!canRead) return null;
  return (
    <SettingsCard title={t('settings.limits.title')} description={t('settings.limits.description')}>
      {review.isError ? (
        <ErrorState onRetry={() => void review.refetch()} />
      ) : !review.data ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : (
        <div className="space-y-5">
          {review.data.pending ? (
            <>
              <LimitList limits={review.data.current} />
              <Pending change={review.data.pending} />
            </>
          ) : (
            <Propose key={JSON.stringify(review.data.current)} current={review.data.current} />
          )}
          <History history={review.data.history} />
        </div>
      )}
    </SettingsCard>
  );
}

function useLimitText() {
  const { t } = useTranslation();
  const f = useFormat();
  return (kind: LimitKind, limits: ApprovalLimitSet) => {
    const rule = limits[kind];
    if (!rule) return t('settings.limits.none');
    const amount = kind === 'quotationDiscount' ? f.percent(rule.limit) : f.money(rule.limit);
    return `${amount} · ${t(`settings.limits.above.${rule.above}`)}`;
  };
}

function LimitList({ limits }: { limits: ApprovalLimitSet }) {
  const { t } = useTranslation();
  const text = useLimitText();
  return (
    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      {LIMIT_KINDS.map((kind) => (
        <div key={kind} className="flex justify-between gap-3 border-b border-line py-1.5">
          <dt className="text-fg-muted">{t(`settings.limits.kind.${kind}`)}</dt>
          <dd className="font-medium">{text(kind, limits)}</dd>
        </div>
      ))}
    </dl>
  );
}

type Draft = Record<LimitKind, { limit: string; above: 'gm' | 'ceo' }>;

function Propose({ current }: { current: LimitReview['current'] }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canPropose = mayCall(role, 'security', 'proposeApprovalLimits', false);
  const propose = useCommand(securityRepository.proposeApprovalLimits);
  const [draft, setDraft] = useState(
    () =>
      Object.fromEntries(
        LIMIT_KINDS.map((k) => [
          k,
          { limit: current[k] ? String(current[k].limit) : '', above: current[k]?.above ?? 'gm' }
        ])
      ) as Draft
  );
  const [reason, setReason] = useState('');
  const edit = (kind: LimitKind, change: Partial<Draft[LimitKind]>) =>
    setDraft((d) => ({ ...d, [kind]: { ...d[kind], ...change } }));
  const limits: ApprovalLimitSet = Object.fromEntries(
    LIMIT_KINDS.filter((k) => draft[k].limit !== '').map((k) => [
      k,
      { limit: Number(draft[k].limit), above: draft[k].above }
    ])
  );
  const changed = LIMIT_KINDS.some(
    (k) => limits[k]?.limit !== current[k]?.limit || limits[k]?.above !== current[k]?.above
  );
  const invalid = (limits.quotationDiscount?.limit ?? 0) > 100;

  return (
    <div className="space-y-4">
      {!canPropose && <ReadOnlyNotice reason={t('settings.limits.onlyExec')} />}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-fg-subtle">
            {(['kind', 'limit', 'above'] as const).map((c) => (
              <th key={c} scope="col" className="pb-2 pe-3 text-start font-medium">
                {t(`settings.limits.col.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {LIMIT_KINDS.map((kind) => {
            const label = t(`settings.limits.kind.${kind}`);
            return (
              <tr key={kind}>
                <th scope="row" className="py-2 pe-3 text-start font-medium">
                  {label}
                </th>
                <td className="py-2 pe-3">
                  <AmountInput
                    aria-label={`${label} — ${t('settings.limits.col.limit')}`}
                    placeholder={t('settings.limits.none')}
                    disabled={!canPropose}
                    value={draft[kind].limit}
                    onChange={(limit) => edit(kind, { limit })}
                  />
                </td>
                <td className="py-2">
                  <Select
                    aria-label={`${label} — ${t('settings.limits.col.above')}`}
                    disabled={!canPropose || draft[kind].limit === ''}
                    value={draft[kind].above}
                    onChange={(e) => edit(kind, { above: e.target.value as 'gm' | 'ceo' })}
                  >
                    <option value="gm">{t('settings.limits.above.gm')}</option>
                    <option value="ceo">{t('settings.limits.above.ceo')}</option>
                  </Select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {canPropose && changed && (
        <>
          <Field label={t('settings.limits.reason')} htmlFor="limit-reason" required>
            <Textarea id="limit-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Button
            size="sm"
            variant="primary"
            icon={<SendIcon />}
            loading={propose.isPending}
            disabledReason={
              invalid
                ? t('settings.limits.err.amount')
                : reason.trim().length < 3
                  ? t('settings.limits.err.reason')
                  : undefined
            }
            onClick={() =>
              propose.mutate(
                { limits, reason: reason.trim() },
                {
                  onSuccess: () => toast.success(t('settings.limits.proposedToast')),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          >
            {t('settings.limits.propose')}
          </Button>
        </>
      )}
    </div>
  );
}

function Pending({ change }: { change: LimitChange }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const { role, user } = usePermission();
  const decide = useCommand(securityRepository.decideApprovalLimits);
  const reason = !mayCall(role, 'security', 'decideApprovalLimits', false)
    ? t('settings.limits.onlyExec')
    : change.proposedBy === user.id
      ? t('settings.limits.err.own')
      : undefined;
  const run = (approve: boolean) =>
    decide.mutate(
      { id: change.id, approve },
      {
        onSuccess: () => toast.success(t(approve ? 'settings.limits.approvedToast' : 'settings.limits.rejectedToast')),
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {t('settings.limits.pending', { name: nameOf(change.proposedBy, f.l) })} · {f.date(change.proposedAt)}
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={<XIcon />}
            disabledReason={reason}
            loading={decide.isPending}
            onClick={() => run(false)}
          >
            {t('approvals.reject')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<CheckIcon />}
            disabledReason={reason}
            loading={decide.isPending}
            onClick={() => run(true)}
          >
            {t('approvals.approve')}
          </Button>
        </div>
      </div>
      <LimitList limits={change.limits} />
      <p className="text-sm text-fg-muted">{change.reason}</p>
    </div>
  );
}

function History({ history }: { history: LimitChange[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const text = useLimitText();
  if (history.length === 0) return null;
  return (
    <ul className="divide-y divide-line border-t border-line">
      {history.map((c) => (
        <li key={c.id} className="space-y-1 py-3 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={c.status === 'approved' ? 'success' : 'danger'}>{t(`status.${c.status}`)}</Badge>
            <span className="text-fg-muted">
              {nameOf(c.proposedBy, f.l)} → {c.decidedBy ? nameOf(c.decidedBy, f.l) : '—'} ·{' '}
              {f.date(c.decidedAt ?? c.proposedAt)}
            </span>
          </div>
          <p>
            {LIMIT_KINDS.filter((k) => c.limits[k])
              .map((k) => `${t(`settings.limits.kind.${k}`)}: ${text(k, c.limits)}`)
              .join(' · ') || t('settings.limits.none')}
          </p>
          <p className="text-xs text-fg-muted">{c.reason}</p>
        </li>
      ))}
    </ul>
  );
}
