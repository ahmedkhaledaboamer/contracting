import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HistoryIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Dialog } from '../../../components/ui/Dialog';
import { useEmployeeName } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { roles } from '../../../lib/permissions';
import type { ChainDecision, ChainStep, ChainView, RecordChain } from '../approvalPolicy';
import { hasChainHistory, useStepText } from '../chainHooks';

const TONE = { done: 'success', current: 'primary', waiting: 'neutral' } as const;

/** Every step of a chain, in order: done, the one waiting now, and those after it (with why an extra step is there). */
export function ChainPreview({ chain }: { chain: ChainView }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const stepText = useStepText();
  return (
    <div className="space-y-2">
      {chain.blocked && <p className="text-sm font-medium text-danger">{t('settings.policy.blocked.budget')}</p>}
      <ol className="space-y-1.5">
        {chain.steps.map((s, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="w-5 text-end font-mono text-xs text-fg-subtle">{i + 1}.</span>
            <span className="font-medium">{stepText(s)}</span>
            {s.mode === 'all' && <Badge tone="info">{t('settings.policy.mode.all')}</Badge>}
            {s.reason && <Badge tone="warning">{t(`settings.policy.reason.${s.reason}`)}</Badge>}
            <Badge tone={TONE[s.status]}>{t(`settings.policy.stepStatus.${s.status}`)}</Badge>
            {s.approvals.map((d) => (
              <span key={`${d.by}-${d.at}`} className="text-xs text-fg-muted">
                {t('settings.policy.approvedBy', { name: nameOf(d.by, f.l) || d.by, date: f.date(d.at) })}
              </span>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The inbox's short form: the step waiting and how many remain after it, and the chain history behind a button. */
export function ChainSummary({ chain }: { chain?: RecordChain }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const history = hasChainHistory(chain) && (
    <>
      <button
        type="button"
        className="mt-0.5 inline-flex items-center gap-1 text-xs text-primary hover:underline"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <HistoryIcon className="size-3" />
        {t('settings.policy.history.open')}
      </button>
      {chain && <ChainHistoryDialog chain={chain} open={open} onClose={() => setOpen(false)} />}
    </>
  );
  return (
    <span className="inline-flex flex-col items-start">
      <ChainNow chain={chain} />
      {history}
    </span>
  );
}

function ChainNow({ chain }: { chain?: RecordChain }) {
  const { t } = useTranslation();
  const stepText = useStepText();
  if (!chain || chain.current === null || !chain.steps.length) return <span className="text-fg-subtle">—</span>;
  const step = chain.steps[chain.current];
  const after = chain.steps.slice(chain.current + 1);
  return (
    <span
      className="text-[13px]"
      title={chain.steps
        .map((s, i) => `${i + 1}. ${stepText(s)} (${t(`settings.policy.stepStatus.${s.status}`)})`)
        .join('\n')}
    >
      <span className="font-medium">
        {t('settings.policy.stepOf', { n: chain.current + 1, total: chain.steps.length })}: {stepText(step)}
      </span>
      {after.length > 0 && (
        <span className="block text-xs text-fg-muted">
          {t('settings.policy.then', { steps: after.map(stepText).join(' → ') })}
        </span>
      )}
    </span>
  );
}

/**
 * ROL-06: who approved or rejected each step of a record's chain, when, on whose behalf and with what note: the chain
 * in progress first, then the chains decided before (a rejected one, or one voided when the request was changed).
 */
export function ChainHistoryDialog({
  chain,
  open,
  onClose
}: {
  chain: RecordChain;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const current = chain.steps.flatMap((s) => s.approvals);
  return (
    <Dialog open={open} onClose={onClose} title={t('settings.policy.history.title')} size="lg">
      <div className="space-y-5">
        {chain.steps.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-medium">{t('settings.policy.history.inProgress')}</h3>
            <Decisions steps={chain.steps} decisions={current} />
          </section>
        )}
        {chain.history.map((h) => (
          <section key={h.id} className="space-y-2">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <Badge tone={h.status === 'approved' ? 'success' : h.status === 'rejected' ? 'danger' : 'neutral'}>
                {t(`settings.policy.history.status.${h.status}`)}
              </Badge>
              {h.closedAt && <span className="text-xs text-fg-muted">{f.date(h.closedAt)}</span>}
            </h3>
            <Decisions steps={h.steps} decisions={h.decisions} />
          </section>
        ))}
        {chain.steps.length === 0 && chain.history.length === 0 && (
          <p className="text-sm text-fg-subtle">{t('settings.policy.history.none')}</p>
        )}
      </div>
    </Dialog>
  );
}

function Decisions({ steps, decisions }: { steps: ChainStep[]; decisions: ChainDecision[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const stepText = useStepText();
  const roleName = (id: string) => {
    const role = roles.find((r) => r.id === id);
    return role ? f.l(role.label) : id;
  };
  if (decisions.length === 0)
    return <p className="text-xs text-fg-subtle">{t('settings.policy.history.noDecisions')}</p>;
  return (
    <ol className="divide-y divide-line rounded-lg border border-line text-[13px]">
      {decisions.map((d) => (
        <li key={`${d.step}-${d.by}-${d.at}`} className="space-y-0.5 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-fg-subtle">{d.step + 1}.</span>
            <span className="text-fg-muted">{steps[d.step] ? stepText(steps[d.step]) : ''}</span>
            <Badge tone={d.approve ? 'success' : 'danger'}>
              {t(d.approve ? 'settings.policy.history.approved' : 'settings.policy.history.rejected')}
            </Badge>
          </div>
          <p>
            <span className="font-medium">{nameOf(d.by, f.l) || d.by}</span>{' '}
            <span className="text-fg-muted">({roleName(d.role)})</span>
            {d.onBehalfOf && (
              <span className="text-fg-muted">
                {' '}
                · {t('settings.policy.history.onBehalfOf', { name: nameOf(d.onBehalfOf, f.l) || d.onBehalfOf })}
              </span>
            )}{' '}
            · <span className="tabular-nums text-fg-muted">{`${f.date(d.at)} ${f.time(d.at)}`}</span>
          </p>
          {d.note && <p className="text-xs text-fg-muted">{t('settings.policy.history.note', { note: d.note })}</p>}
        </li>
      ))}
    </ol>
  );
}
