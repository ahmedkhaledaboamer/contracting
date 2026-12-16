import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlayIcon, PlusIcon, SendIcon, Trash2Icon, XIcon } from 'lucide-react';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Field, Select, Textarea } from '../../../components/ui/Input';
import { PercentInput } from '../../../components/ui/NumberInput';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useEmployeeList, useProjectList, useSupplierList } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { LIMIT_KINDS, type LimitKind } from '../../../lib/accessRules';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { roles } from '../../../lib/permissions';
import type { RoleId } from '../../../types/domain';
import {
  samePolicy,
  type ApprovalPolicy,
  type PolicyBand,
  type PolicyStep,
  type Simulation
} from '../../security/approvalPolicy';
import { ChainPreview } from '../../security/components/ChainSteps';
import { useStepText } from '../../security/chainHooks';
import { limitKeys, securityRepository, type LimitReview } from '../../security/repository';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { SettingsCard } from './SettingsCard';

/**
 * Settings › Approvals › approval chains (ROL-06, PRC-04): per kind, value bands with ordered steps (sequential), each
 * step one or more roles or people ("any one" or "all of them": parallel), optionally on a condition; extra steps on
 * purchase orders for budget, advance and supplier risk; and a simulation that creates nothing. Empty until the
 * client sets it: a kind without bands keeps its single limit. Proposed with the limits, approved by the other of the
 * CEO and GM.
 */
export function ApprovalPolicyCard() {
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
    <SettingsCard title={t('settings.policy.title')} description={t('settings.policy.description')}>
      {review.isError ? (
        <ErrorState onRetry={() => void review.refetch()} />
      ) : !review.data ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : (
        <div className="space-y-6">
          {review.data.pending ? (
            <div className="space-y-3">
              <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
                {t('settings.policy.pendingNote')}
              </p>
              <PolicySummary policy={review.data.pending.policy ?? review.data.policy} />
              <SimulationPanel />
            </div>
          ) : (
            <Editor key={JSON.stringify(review.data.policy)} review={review.data} />
          )}
        </div>
      )}
    </SettingsCard>
  );
}

/** A policy in words: each kind's bands and steps, and the extra rules of purchase orders. */
export function PolicySummary({ policy }: { policy: ApprovalPolicy }) {
  const { t } = useTranslation();
  const f = useFormat();
  const stepText = useStepText();
  const kinds = LIMIT_KINDS.filter((k) => policy.chains[k]?.length);
  const value = (kind: LimitKind, v: number) => (kind === 'quotationDiscount' ? f.percent(v) : f.money(v));
  return (
    <div className="space-y-2 text-[13px]">
      {kinds.length === 0 ? (
        <p className="text-fg-muted">{t('settings.policy.none')}</p>
      ) : (
        kinds.map((kind) => (
          <div key={kind}>
            <p className="font-medium">{t(`settings.limits.kind.${kind}`)}</p>
            <ul className="ms-4 list-disc text-fg-muted">
              {policy.chains[kind]!.map((b, i) => (
                <li key={i}>
                  {b.max === null
                    ? t('settings.policy.fromOnly', { min: value(kind, b.min) })
                    : t('settings.policy.range', { min: value(kind, b.min), max: value(kind, b.max) })}
                  : {b.steps.map(stepText).join(' → ')}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      <p className="text-fg-muted">
        {t('settings.policy.extrasSummary', {
          budget: t(`settings.policy.budgetAction.${policy.budget.action}`),
          advance: policy.advance.percent === null ? t('settings.policy.off') : f.percent(policy.advance.percent)
        })}
      </p>
    </div>
  );
}

const roleLabel = (f: ReturnType<typeof useFormat>, id: RoleId) => {
  const r = roles.find((x) => x.id === id);
  return r ? f.l(r.label) : id;
};

function Editor({ review }: { review: LimitReview }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canPropose = mayCall(role, 'security', 'proposeApprovalLimits', false);
  const propose = useCommand(securityRepository.proposeApprovalLimits);
  const [draft, setDraft] = useState<ApprovalPolicy>(review.policy);
  const [kind, setKind] = useState<LimitKind>('purchaseOrder');
  const [reason, setReason] = useState('');
  const bands = draft.chains[kind] ?? [];
  const setBands = (next: PolicyBand[]) =>
    setDraft((d) => {
      const chains = { ...d.chains, [kind]: next };
      if (!next.length) delete chains[kind];
      return { ...d, chains };
    });
  const editBand = (i: number, change: Partial<PolicyBand>) =>
    setBands(bands.map((b, at) => (at === i ? { ...b, ...change } : b)));
  const editStep = (i: number, s: number, change: Partial<PolicyStep>) =>
    editBand(i, { steps: bands[i].steps.map((x, at) => (at === s ? { ...x, ...change } : x)) });
  const changed = !samePolicy(draft, review.policy);
  const percentKind = kind === 'quotationDiscount';
  const ValueInput = percentKind ? PercentInput : AmountInput;
  const disabled = !canPropose;

  return (
    <div className="space-y-5">
      {!canPropose && <ReadOnlyNotice reason={t('settings.limits.onlyExec')} />}
      <Field label={t('settings.policy.kind')} htmlFor="policy-kind" className="max-w-xs">
        <Select id="policy-kind" value={kind} onChange={(e) => setKind(e.target.value as LimitKind)}>
          {LIMIT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`settings.limits.kind.${k}`)}
              {draft.chains[k]?.length ? ` (${draft.chains[k]!.length})` : ''}
            </option>
          ))}
        </Select>
      </Field>
      {bands.length === 0 && <p className="text-sm text-fg-muted">{t('settings.policy.noBands')}</p>}
      {bands.map((band, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('settings.policy.min')} htmlFor={`band-min-${i}`}>
              <ValueInput
                id={`band-min-${i}`}
                disabled={disabled}
                value={String(band.min)}
                onChange={(v) => editBand(i, { min: Number(v) || 0 })}
              />
            </Field>
            <Field label={t('settings.policy.max')} htmlFor={`band-max-${i}`} hint={t('settings.policy.maxHint')}>
              <ValueInput
                id={`band-max-${i}`}
                disabled={disabled}
                value={band.max === null ? '' : String(band.max)}
                onChange={(v) => editBand(i, { max: v === '' ? null : Number(v) })}
              />
            </Field>
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2Icon />}
              disabled={disabled}
              onClick={() => setBands(bands.filter((_, at) => at !== i))}
            >
              {t('settings.policy.removeBand')}
            </Button>
          </div>
          <ol className="space-y-3">
            {band.steps.map((step, s) => (
              <StepEditor
                key={s}
                index={s}
                step={step}
                disabled={disabled}
                onChange={(change) => editStep(i, s, change)}
                onRemove={() => editBand(i, { steps: band.steps.filter((_, at) => at !== s) })}
              />
            ))}
          </ol>
          <Button
            size="xs"
            variant="ghost"
            icon={<PlusIcon />}
            disabled={disabled || band.steps.length >= 8}
            onClick={() => editBand(i, { steps: [...band.steps, { roles: ['gm'], users: [], mode: 'any' }] })}
          >
            {t('settings.policy.addStep')}
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="secondary"
        icon={<PlusIcon />}
        disabled={disabled || (bands.length > 0 && bands[bands.length - 1].max === null)}
        onClick={() =>
          setBands([
            ...bands,
            {
              min: bands.length ? (bands[bands.length - 1].max ?? 0) : 0,
              max: null,
              steps: [{ roles: ['gm'], users: [], mode: 'any' }]
            }
          ])
        }
      >
        {t('settings.policy.addBand')}
      </Button>

      <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
        <Field label={t('settings.policy.budgetRule')} htmlFor="policy-budget" hint={t('settings.policy.budgetHint')}>
          <Select
            id="policy-budget"
            disabled={disabled}
            value={draft.budget.action}
            onChange={(e) =>
              setDraft((d) => ({ ...d, budget: { ...d.budget, action: e.target.value as 'step' | 'block' } }))
            }
          >
            <option value="step">{t('settings.policy.budgetAction.step')}</option>
            <option value="block">{t('settings.policy.budgetAction.block')}</option>
          </Select>
        </Field>
        <Field label={t('settings.policy.extraRole')} htmlFor="policy-budget-role">
          <RoleSelect
            id="policy-budget-role"
            disabled={disabled || draft.budget.action === 'block'}
            value={draft.budget.role}
            onChange={(r) => setDraft((d) => ({ ...d, budget: { ...d.budget, role: r } }))}
          />
        </Field>
        <span />
        <Field
          label={t('settings.policy.advanceRule')}
          htmlFor="policy-advance"
          hint={t('settings.policy.advanceHint')}
        >
          <PercentInput
            id="policy-advance"
            disabled={disabled}
            placeholder={t('settings.policy.off')}
            value={draft.advance.percent === null ? '' : String(draft.advance.percent)}
            onChange={(v) =>
              setDraft((d) => ({ ...d, advance: { ...d.advance, percent: v === '' ? null : Number(v) } }))
            }
          />
        </Field>
        <Field label={t('settings.policy.extraRole')} htmlFor="policy-advance-role">
          <RoleSelect
            id="policy-advance-role"
            disabled={disabled}
            value={draft.advance.role}
            onChange={(r) => setDraft((d) => ({ ...d, advance: { ...d.advance, role: r } }))}
          />
        </Field>
        <Field label={t('settings.policy.riskRule')} htmlFor="policy-risk-role" hint={t('settings.policy.riskHint')}>
          <RoleSelect
            id="policy-risk-role"
            disabled={disabled}
            value={draft.supplierRisk.role}
            onChange={(r) => setDraft((d) => ({ ...d, supplierRisk: { role: r } }))}
          />
        </Field>
      </div>
      <p className="text-xs text-fg-muted">{t('settings.policy.extrasNote')}</p>

      {canPropose && changed && (
        <div className="space-y-3">
          <Field label={t('settings.limits.reason')} htmlFor="policy-reason" required>
            <Textarea id="policy-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={<SendIcon />}
              loading={propose.isPending}
              disabledReason={reason.trim().length < 3 ? t('settings.limits.err.reason') : undefined}
              onClick={() =>
                propose.mutate(
                  { limits: review.current, policy: draft, reason: reason.trim() },
                  {
                    onSuccess: () => toast.success(t('settings.policy.proposedToast')),
                    onError: (e) => toast.error(errorText(t, e))
                  }
                )
              }
            >
              {t('settings.limits.propose')}
            </Button>
            <Button size="sm" variant="ghost" icon={<XIcon />} onClick={() => setDraft(review.policy)}>
              {t('settings.policy.discard')}
            </Button>
          </div>
        </div>
      )}
      <SimulationPanel draft={changed ? draft : undefined} />
    </div>
  );
}

function RoleSelect({
  id,
  value,
  disabled,
  onChange
}: {
  id: string;
  value: RoleId;
  disabled?: boolean;
  onChange: (role: RoleId) => void;
}) {
  const f = useFormat();
  return (
    <Select id={id} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value as RoleId)}>
      {roles.map((r) => (
        <option key={r.id} value={r.id}>
          {f.l(r.label)}
        </option>
      ))}
    </Select>
  );
}

function StepEditor({
  index,
  step,
  disabled,
  onChange,
  onRemove
}: {
  index: number;
  step: PolicyStep;
  disabled: boolean;
  onChange: (change: Partial<PolicyStep>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const staff = useEmployeeList();
  return (
    <li className="space-y-2 rounded-lg bg-surface-2 p-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="font-mono text-xs text-fg-subtle">{index + 1}.</span>
        {step.roles.map((r) => (
          <Badge key={r} tone="primary">
            {roleLabel(f, r)}
            {!disabled && (
              <button
                type="button"
                className="ms-1"
                aria-label={t('settings.policy.removeApprover')}
                onClick={() => onChange({ roles: step.roles.filter((x) => x !== r) })}
              >
                ×
              </button>
            )}
          </Badge>
        ))}
        {step.users.map((u) => (
          <Badge key={u} tone="violet">
            {f.l(staff.find((e) => e.id === u)?.name) || u}
            {!disabled && (
              <button
                type="button"
                className="ms-1"
                aria-label={t('settings.policy.removeApprover')}
                onClick={() => onChange({ users: step.users.filter((x) => x !== u) })}
              >
                ×
              </button>
            )}
          </Badge>
        ))}
        <Button size="xs" variant="ghost" icon={<Trash2Icon />} disabled={disabled} onClick={onRemove}>
          {t('settings.policy.removeStep')}
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <Select
          aria-label={t('settings.policy.addRole')}
          disabled={disabled}
          value=""
          onChange={(e) =>
            e.target.value && onChange({ roles: [...new Set([...step.roles, e.target.value as RoleId])] })
          }
        >
          <option value="">{t('settings.policy.addRole')}</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {f.l(r.label)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('settings.policy.addUser')}
          disabled={disabled}
          value=""
          onChange={(e) => e.target.value && onChange({ users: [...new Set([...step.users, e.target.value])] })}
        >
          <option value="">{t('settings.policy.addUser')}</option>
          {staff.map((e) => (
            <option key={e.id} value={e.id}>
              {f.l(e.name)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('settings.policy.modeLabel')}
          disabled={disabled}
          value={step.mode}
          onChange={(e) => onChange({ mode: e.target.value as 'any' | 'all' })}
        >
          <option value="any">{t('settings.policy.mode.any')}</option>
          <option value="all">{t('settings.policy.mode.all')}</option>
        </Select>
        <div className="flex gap-1">
          <Select
            aria-label={t('settings.policy.condition')}
            disabled={disabled}
            value={step.condition ? `${step.condition.field}:${step.condition.op}` : ''}
            onChange={(e) => {
              if (!e.target.value) return onChange({ condition: undefined });
              const [field, op] = e.target.value.split(':') as ['amount' | 'discount', 'gt' | 'gte' | 'lt' | 'lte'];
              onChange({ condition: { field, op, value: step.condition?.value ?? 0 } });
            }}
          >
            <option value="">{t('settings.policy.always')}</option>
            {(['amount', 'discount'] as const).flatMap((field) =>
              (['gt', 'gte', 'lt', 'lte'] as const).map((op) => (
                <option key={`${field}:${op}`} value={`${field}:${op}`}>
                  {t(`settings.policy.field.${field}`)} {t(`settings.policy.op.${op}`)}
                </option>
              ))
            )}
          </Select>
          {step.condition && (
            <AmountInput
              aria-label={t('settings.policy.conditionValue')}
              disabled={disabled}
              value={String(step.condition.value)}
              onChange={(v) => onChange({ condition: { ...step.condition!, value: Number(v) || 0 } })}
            />
          )}
        </div>
      </div>
    </li>
  );
}

/** What a request would need, without creating anything: with the policy in force, or the draft being edited. */
function SimulationPanel({ draft }: { draft?: ApprovalPolicy }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const projects = useProjectList();
  const suppliers = useSupplierList();
  const simulate = useCommand(securityRepository.simulateApprovalPolicy);
  const [kind, setKind] = useState<LimitKind>('purchaseOrder');
  const [amount, setAmount] = useState('');
  const [discount, setDiscount] = useState('');
  const [projectId, setProjectId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [advance, setAdvance] = useState('');
  const [result, setResult] = useState<Simulation | null>(null);
  if (!mayCall(role, 'security', 'simulateApprovalPolicy', false)) return null;
  const run = () =>
    simulate.mutate(
      {
        kind,
        amount: Number(amount) || 0,
        ...(kind === 'quotation' && discount !== '' ? { discount: Number(discount) } : {}),
        ...(kind === 'purchaseOrder'
          ? {
              ...(projectId ? { projectId } : {}),
              ...(supplierId ? { supplierId } : {}),
              ...(advance !== '' ? { advancePercent: Number(advance) } : {})
            }
          : {}),
        ...(draft ? { policy: draft } : {})
      },
      { onSuccess: setResult, onError: (e) => toast.error(errorText(t, e)) }
    );
  return (
    <div className="space-y-3 border-t border-line pt-5">
      <h3 className="text-sm font-semibold">{t('settings.policy.simulate')}</h3>
      <p className="text-xs text-fg-muted">
        {t(draft ? 'settings.policy.simulateDraftHint' : 'settings.policy.simulateHint')}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('settings.policy.kind')} htmlFor="sim-kind">
          <Select id="sim-kind" value={kind} onChange={(e) => setKind(e.target.value as LimitKind)}>
            {LIMIT_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`settings.limits.kind.${k}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('settings.policy.amount')} htmlFor="sim-amount">
          {kind === 'quotationDiscount' ? (
            <PercentInput id="sim-amount" value={amount} onChange={setAmount} />
          ) : (
            <AmountInput id="sim-amount" value={amount} onChange={setAmount} />
          )}
        </Field>
        {kind === 'quotation' && (
          <Field label={t('settings.policy.field.discount')} htmlFor="sim-discount">
            <PercentInput id="sim-discount" value={discount} onChange={setDiscount} />
          </Field>
        )}
        {kind === 'purchaseOrder' && (
          <>
            <Field label={t('settings.policy.project')} htmlFor="sim-project">
              <Select id="sim-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">—</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} {f.l(p.title)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('proc.sup.name')} htmlFor="sim-supplier">
              <Select id="sim-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">—</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {f.l(s.name)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('proc.direct.advance')} htmlFor="sim-advance">
              <PercentInput id="sim-advance" value={advance} onChange={setAdvance} />
            </Field>
          </>
        )}
      </div>
      <Button size="sm" variant="secondary" icon={<PlayIcon />} loading={simulate.isPending} onClick={run}>
        {t('settings.policy.run')}
      </Button>
      {result &&
        (result.configured ? (
          <div className="space-y-2 rounded-xl border border-line p-3">
            <ChainPreview chain={result} />
            {result.checks?.budget && (
              <p className="text-xs text-fg-muted">
                {t('settings.policy.budgetCheck', {
                  budget: f.money(result.checks.budget.budget),
                  after: f.money(result.checks.budget.after)
                })}
              </p>
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-line p-3 text-sm">
            {result.fallback
              ? t(`settings.policy.fallback.${result.fallback.above}`, { limit: f.money(result.fallback.limit) })
              : t('settings.policy.fallback.none')}
          </p>
        ))}
    </div>
  );
}
