import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { WorkflowCase } from '../../../types/domain';
import { workflowSteps } from '../../../config/workflowSteps';
import { useFormat } from '../../../lib/format';
import { projectProgress } from '../../../utils/projects';
import { Button } from '../../../components/ui/Button';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { useCaseFacts } from '../api';
import { OperationsChain } from '../../operations/components/OperationsChain';

const steps = ['materials', 'purchase', 'execution', 'followup', 'testing', 'handover'];

/** Live state of a Phase 2 step, with the way into its own screen. */
export function OperationsStepFacts({ wf, index }: { wf: WorkflowCase; index: number }) {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { role, canNav } = usePermission();
  const { data: facts } = useCaseFacts(wf.id);
  const key = workflowSteps[index].key;
  if (!facts) return null;
  if (key === 'payment' || key === 'amc') {
    const { invoice, amc, project: linked } = facts;
    // The API leaves out records of a department the role does not see; that is not the same as "none yet".
    if (!linked || !canNav(key === 'amc' ? 'amc' : 'invoices')) return null;
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-2/30 p-3 text-[13px]">
        {key === 'payment' &&
          (invoice ? (
            <>
              <span className="font-mono text-xs">{invoice.code}</span>
              <span className="tabular-nums">
                {f.money(invoice.paid)} / {f.money(invoice.total)}
              </span>
              <StatusBadge status={invoice.status} />
            </>
          ) : (
            <span className="text-fg-muted">{t('workflow.ops.noInvoice')}</span>
          ))}
        {key === 'amc' &&
          (amc ? (
            <>
              <span className="font-mono text-xs">{amc.code}</span>
              <span className="text-fg-muted">{t('workflow.ops.amcActive', { n: f.number(amc.visitsPerYear) })}</span>
            </>
          ) : (
            <span className="text-fg-muted">{t('workflow.ops.noAmc')}</span>
          ))}
        <Button size="xs" onClick={() => navigate({ to: key === 'amc' ? '/service/amc' : '/finance/invoices' })}>
          {t('workflow.openRecord')}
        </Button>
      </div>
    );
  }
  if (!steps.includes(key)) return null;
  const { project, mr, po, pr, testsDone, testsTotal } = facts;

  if (!project) {
    return (
      <p className="rounded-lg bg-surface-2/60 px-3 py-2 text-[13px] text-fg-muted">
        {t('workflow.ops.notRegistered')}
      </p>
    );
  }
  const progress = projectProgress(project);
  const pct = testsTotal ? (testsDone / testsTotal) * 100 : 0;

  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface-2/30 p-3 text-[13px]">
      {(key === 'materials' || key === 'purchase') &&
        mayCall(role, 'procurement', 'listMaterialRequests', true) &&
        (mr ? (
          <>
            <OperationsChain mrId={mr.id} />
            <div className="flex flex-wrap items-center gap-2">
              {pr && <StatusBadge status={pr.status} />}
              {po && <StatusBadge status={po.status} />}
            </div>
          </>
        ) : (
          <p className="text-fg-muted">{t('workflow.ops.noMr', { n: f.number(project.boqItems.length) })}</p>
        ))}
      {(key === 'execution' || key === 'followup') && (
        <div>
          <div className="mb-1 flex justify-between">
            <span className="text-fg-muted">{t('tech.sheet.install')}</span>
            <span className="tabular-nums">{f.percent(progress)}</span>
          </div>
          <ProgressBar value={progress} label={t('tech.sheet.install')} />
        </div>
      )}
      {key === 'testing' && (
        <div>
          <div className="mb-1 flex justify-between">
            <span className="text-fg-muted">{t('tech.sheet.testing')}</span>
            <span className="tabular-nums">
              {f.number(testsDone)} / {f.number(testsTotal)}
            </span>
          </div>
          <ProgressBar value={pct} label={t('tech.sheet.testing')} />
        </div>
      )}
      {key === 'handover' && (
        <p className="text-fg-muted">
          {project.handover
            ? t('workflow.ops.signed', { code: project.handover.certificateCode })
            : t('workflow.ops.awaitingSign')}
        </p>
      )}
      {canNav('projects') ? (
        <Button size="xs" onClick={() => navigate({ to: '/projects/$projectId', params: { projectId: project.id } })}>
          {project.code}
        </Button>
      ) : (
        <span className="font-mono text-xs">{project.code}</span>
      )}
    </div>
  );
}
