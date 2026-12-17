import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PencilIcon, PrinterIcon } from 'lucide-react';
import { taskStatuses, type TaskStatus, type TechTask } from '../../../types/operations';
import { systemById } from '../../../config/systems';
import { mayCall, seesStockBalances } from '../../../lib/accessPolicy';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { optimistic, useCommand } from '../../../lib/api/useCommand';
import { snagKeys, taskKeys } from '../../../lib/api/queryKeys';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { RecordDetails, type RecordLink } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useChecklists, useMaterialRequests, useSiteReports, useSnags, useTasks } from '../../operations/api';
import { useChainProgress } from '../../operations/chainLinks';
import { OperationsChain } from '../../operations/components/OperationsChain';
import {
  useEmployeeById,
  useProjectCode,
  usePurchaseOrderList,
  useProjectList,
  usePurchaseRequestList
} from '../../../hooks/useLookups';
import { technicalRepository } from '../repository';
import { PrintReportButton, ReportReviewPanel } from '../../service/components/ReportParts';
import { MaterialRequestActions } from './MaterialRequestActions';
import { MaterialLineRow } from './MaterialLineRow';
import { SrfAnswersView } from './SrfFormFields';
import type { Snag } from '../../../types/operations';

/** Matches a URL value against a record's id or code. */
const named = (r: { id: string; code: string }, wanted: string | null) =>
  wanted !== null && (r.id === wanted || r.code === wanted);

function NotFound({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <RecordDetails open onClose={onClose} title={t('records.details')} fields={[]}>
      <p className="text-[13px] text-fg-muted">{t('records.notFound')}</p>
    </RecordDetails>
  );
}

const projectLink = (label: string, id: string, code: string): RecordLink => ({
  label: `${label} ${code}`,
  to: `/projects/${id}`
});

/** A task's details: dates, assignee, linked material and purchase records, and the moves the role may make. */
export function TaskDetails({
  id,
  onClose,
  onEdit
}: {
  id: string | null;
  onClose: () => void;
  onEdit?: (task: TechTask) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const tasks = useTasks();
  const projects = useProjectList();
  const mrs = useMaterialRequests();
  const prs = usePurchaseRequestList();
  const pos = usePurchaseOrderList();
  const move = useCommand(technicalRepository.moveTask, undefined, {
    optimistic: [
      optimistic<TechTask[], { id: string; status: TaskStatus }>(taskKeys.list(), (rows, v) =>
        rows.map((x) => (x.id === v.id ? { ...x, status: v.status } : x))
      )
    ]
  });
  if (id === null || tasks.isLoading) return null;
  const task = (tasks.data ?? []).find((x) => named(x, id));
  if (!task) return <NotFound onClose={onClose} />;
  const canEdit = can('technical', 'edit');
  const phase = projects.find((p) => p.id === task.projectId)?.phases.find((x) => x.id === task.phaseId);
  const mr = task.materialRequestId ? (mrs.data ?? []).find((m) => m.id === task.materialRequestId) : undefined;
  const pr = task.purchaseRequestId ? prs.find((r) => r.id === task.purchaseRequestId) : undefined;
  const po = task.purchaseOrderId ? pos.find((o) => o.id === task.purchaseOrderId) : undefined;
  const date = (iso?: string) => (iso ? f.date(iso) : '—');
  const links: RecordLink[] = [
    projectLink(t('chain.project'), task.projectId, codeOf(task.projectId)),
    ...(mr ? [{ label: `${t('chain.mr')} ${mr.code}`, to: `/technical/material-requests?open=${mr.id}` }] : []),
    ...(pr ? [{ label: `${t('chain.pr')} ${pr.code}`, to: `/procurement/requests?open=${pr.id}` }] : []),
    ...(po ? [{ label: `${t('chain.po')} ${po.code}`, to: `/procurement/orders?open=${po.id}` }] : [])
  ];
  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${task.code} · ${f.l(task.title)}`}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={task.status === 'done' ? 'success' : task.status === 'todo' ? 'neutral' : 'info'} dot>
            {t(`tech.tasks.${task.status}`)}
          </Badge>
          <StatusBadge status={task.priority} />
        </span>
      }
      fields={[
        { label: t('chain.project'), value: codeOf(task.projectId) },
        { label: t('materials.col.system'), value: f.l(systemById[task.system]?.label) },
        { label: t('opsForms.task.phase'), value: phase ? f.l(phase.name) : '—' },
        { label: t('tech.tasks.assignee'), value: f.l(employeeById(task.assigneeId)?.name) },
        { label: t('design.col.due'), value: date(task.due) },
        { label: t('projects.plan.plannedStart'), value: date(task.plannedStart) },
        { label: t('projects.plan.plannedFinish'), value: date(task.plannedFinish ?? task.due) },
        { label: t('projects.plan.actualStart'), value: date(task.actualStart) },
        { label: t('projects.plan.actualFinish'), value: date(task.actualFinish) }
      ]}
      links={links}
      actions={
        canEdit ? (
          <>
            {onEdit && (
              <Button size="sm" variant="ghost" icon={<PencilIcon />} onClick={() => onEdit(task)}>
                {t('opsForms.task.edit')}
              </Button>
            )}
            {taskStatuses
              .filter((s) => s !== task.status)
              .map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={taskStatuses.indexOf(s) === taskStatuses.indexOf(task.status) + 1 ? 'primary' : 'secondary'}
                  loading={move.isPending && move.variables?.status === s}
                  onClick={() =>
                    move.mutate(
                      { id: task.id, status: s },
                      {
                        onSuccess: () => toast.success(t('common.updated')),
                        onError: (e) => toast.error(errorText(t, e))
                      }
                    )
                  }
                >
                  {t('recTech.moveTo', { status: t(`tech.tasks.${s}`) })}
                </Button>
              ))}
          </>
        ) : undefined
      }
    />
  );
}

/** A snag's details, with close and edit for roles that may change it. */
export function SnagDetails({
  id,
  onClose,
  onEdit
}: {
  id: string | null;
  onClose: () => void;
  onEdit?: (snag: Snag) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const snags = useSnags();
  const close = useCommand(
    technicalRepository.setSnagStatus,
    (snagId: string) => ({ id: snagId, status: 'resolved' as const }),
    {
      optimistic: [
        optimistic<Snag[], string>(snagKeys.list(), (rows, snagId) =>
          rows.map((x) => (x.id === snagId ? { ...x, status: 'resolved' } : x))
        )
      ]
    }
  );
  if (id === null || snags.isLoading) return null;
  const snag = (snags.data ?? []).find((x) => named(x, id));
  if (!snag) return <NotFound onClose={onClose} />;
  const canEdit = can('technical', 'edit');
  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${snag.code} · ${f.l(snag.title)}`}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status={snag.status} />
          <StatusBadge status={snag.severity} />
        </span>
      }
      fields={[
        { label: t('chain.project'), value: codeOf(snag.projectId) },
        { label: t('tech.snag.location'), value: f.l(snag.location) },
        { label: t('tech.tasks.assignee'), value: f.l(employeeById(snag.assigneeId)?.name) },
        { label: t('recTech.reported'), value: f.date(snag.date) }
      ]}
      links={[projectLink(t('chain.project'), snag.projectId, codeOf(snag.projectId))]}
      actions={
        canEdit ? (
          <>
            {onEdit && (
              <Button size="sm" variant="ghost" icon={<PencilIcon />} onClick={() => onEdit(snag)}>
                {t('opsForms.snag.edit')}
              </Button>
            )}
            {snag.status !== 'resolved' && (
              <Button
                size="sm"
                variant="primary"
                loading={close.isPending}
                onClick={() =>
                  close.mutate(snag.id, {
                    onSuccess: () => toast.success(t('common.updated')),
                    onError: (e) => toast.error(errorText(t, e))
                  })
                }
              >
                {t('tech.snag.close')}
              </Button>
            )}
          </>
        ) : undefined
      }
    />
  );
}

/** A testing or QC checklist: every item with its result, and the Technical Manager's review. */
export function ChecklistDetails({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const lists = useChecklists();
  if (id === null || lists.isLoading) return null;
  const list = (lists.data ?? []).find((x) => named(x, id));
  if (!list) return <NotFound onClose={onClose} />;
  const passed = list.items.filter((i) => i.state === 'pass').length;
  const review = list.reviewStatus ?? 'pending';
  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${list.code} · ${f.l(list.title)}`}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={passed === list.items.length ? 'success' : 'warning'}>
            {f.number(passed)} / {f.number(list.items.length)}
          </Badge>
          <Badge tone={review === 'approved' ? 'success' : review === 'rejected' ? 'danger' : 'neutral'} dot>
            {t(`tech.test.review.${review}`)}
          </Badge>
        </span>
      }
      fields={[
        { label: t('chain.project'), value: codeOf(list.projectId) },
        { label: t('materials.col.system'), value: f.l(systemById[list.system]?.label) },
        { label: t('recTech.kind'), value: t(list.kind === 'qc' ? 'tech.test.tabQc' : 'tech.test.tabTesting') },
        { label: t('recTech.inspector'), value: f.l(employeeById(list.inspectorId)?.name) },
        { label: t('tech.reports.date'), value: f.date(list.date) },
        ...(list.reviewedBy
          ? [
              {
                label: t('recTech.reviewedBy'),
                value: `${f.l(employeeById(list.reviewedBy)?.name)}${list.reviewedAt ? ` · ${f.date(list.reviewedAt)}` : ''}`
              }
            ]
          : []),
        ...(list.rejectionReason ? [{ label: t('approvals.comment'), value: list.rejectionReason, full: true }] : [])
      ]}
      links={[projectLink(t('chain.project'), list.projectId, codeOf(list.projectId))]}
    >
      <div>
        <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('recTech.items')}</h3>
        <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {list.items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0">{f.l(i.label)}</span>
                {i.mandatory && <Badge>{t('tech.test.mandatory')}</Badge>}
              </span>
              <Badge tone={i.state === 'pass' ? 'success' : i.state === 'fail' ? 'danger' : 'neutral'} dot>
                {i.state === 'pending' ? t('tech.test.review.pending') : t(`tech.test.${i.state}`)}
              </Badge>
            </li>
          ))}
        </ul>
      </div>
    </RecordDetails>
  );
}

/** A daily site report with its photos. */
export function SiteReportDetails({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const reports = useSiteReports();
  const { role } = usePermission();
  const review = useCommand(technicalRepository.reviewReport);
  if (id === null || reports.isLoading) return null;
  const report = (reports.data ?? []).find((x) => named(x, id));
  if (!report) return <NotFound onClose={onClose} />;
  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${report.code} · ${codeOf(report.projectId)}`}
      subtitle={f.date(report.date)}
      fields={[
        { label: t('chain.project'), value: codeOf(report.projectId) },
        { label: t('tech.reports.author'), value: f.l(employeeById(report.authorId)?.name) },
        { label: t('tech.reports.type'), value: t(`tech.reports.types.${report.type ?? 'daily'}`) },
        { label: t('tech.reports.crew'), value: f.number(report.crew) },
        { label: t('tech.reports.hours'), value: f.number(report.hours) },
        { label: t('tech.reports.summary'), value: f.l(report.summary), full: true }
      ]}
      links={[projectLink(t('chain.project'), report.projectId, codeOf(report.projectId))]}
    >
      <div>
        <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('tech.reports.photos')}</h3>
        {report.photos.length ? (
          <div className="flex flex-wrap gap-2">
            {report.photos.map((src, i) => (
              <img key={i} src={src} alt="" className="size-24 rounded-md object-cover" />
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-fg-subtle">{t('recTech.noPhotos')}</p>
        )}
      </div>
      {(report.materials ?? []).length > 0 && (
        <p className="text-[13px]">
          {t('svc.report.materials')}: {report.materials?.map((m) => `${m.name} × ${f.number(m.qty)}`).join(' · ')}
        </p>
      )}
      {report.signature && (
        <div>
          <img
            src={report.signature}
            alt={t('svc.field.signature')}
            className="h-16 rounded border border-line bg-white"
          />
          <p className="text-xs text-fg-subtle">{report.signedBy}</p>
        </div>
      )}
      <ReportReviewPanel
        review={report.review}
        authorId={report.authorId}
        canReview={mayCall(role, 'technical', 'reviewReport', false)}
        busy={review.isPending}
        onDecide={(approve, reason) =>
          review.mutate(
            { id: report.id, approve, reason },
            {
              onSuccess: () => toast.success(t('common.updated')),
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
      <PrintReportButton
        report={{
          code: report.code,
          title: 'tech.reports.docTitle',
          facts: [
            ['chain.project', codeOf(report.projectId)],
            ['tech.reports.type', t(`tech.reports.types.${report.type ?? 'daily'}`)],
            ['tech.reports.date', f.date(report.date)],
            ['tech.reports.author', f.l(employeeById(report.authorId)?.name)],
            ['tech.reports.crew', f.number(report.crew)],
            ['tech.reports.hours', f.number(report.hours)],
            ['tech.reports.summary', f.l(report.summary)]
          ],
          materials: report.materials ?? [],
          photos: report.photos,
          signedBy: report.signedBy,
          signature: report.signature
        }}
      />
    </RecordDetails>
  );
}

/** A material request: its lines, the purchase request it raised and the whole operations chain. */
export function MaterialRequestDetails({
  id,
  onClose,
  actions
}: {
  id: string | null;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  // Engineers request materials; stock balances (and the stock / purchase split) stay with Procurement.
  const seesStock = seesStockBalances(role);
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const chainProgress = useChainProgress();
  const prs = usePurchaseRequestList();
  const mrs = useMaterialRequests();
  if (id === null || mrs.isLoading) return null;
  const mr = (mrs.data ?? []).find((x) => named(x, id));
  if (!mr) return <NotFound onClose={onClose} />;
  const pr = prs.find((x) => x.mrId === mr.id);
  const place = mr.ticketId || mr.visitId ? t('svc.parts.service') : codeOf(mr.projectId);
  const print = () => {
    const cells = (tag: string, values: string[]) =>
      `<tr>${values.map((v) => `<${tag}>${escapeHtml(v)}</${tag}>`).join('')}</tr>`;
    const title = `${t('tech.mr.title')} ${mr.code}`;
    printHtml(
      title,
      f.isRtl,
      `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(
        [place, f.l(employeeById(mr.requestedBy)?.name), f.date(mr.neededBy)].join(' · ')
      )}</p><table><thead>${cells('th', [t('stk.print.item'), t('stk.print.model'), t('boq.col.qty'), t('stk.print.received')])}</thead><tbody>${mr.lines
        .map((l) => cells('td', [f.l(l.name), l.model, f.number(l.qty), '']))
        .join('')}</tbody></table>`
    );
  };
  return (
    <RecordDetails
      open
      onClose={onClose}
      size="xl"
      title={`${mr.code} · ${place}`}
      subtitle={
        <span className="inline-flex gap-2">
          <StatusBadge status={mr.status} />
          {mr.overBoq && (
            <Badge tone="warning" dot>
              {t('stk.mr.overBoq')}
            </Badge>
          )}
        </span>
      }
      fields={[
        { label: t('chain.project'), value: place },
        { label: t('tech.mr.by'), value: f.l(employeeById(mr.requestedBy)?.name) },
        { label: t('recTech.created'), value: f.date(mr.createdAt) },
        { label: t('tech.mr.neededBy'), value: f.date(mr.neededBy) },
        { label: t('stk.mr.priority'), value: t(`stk.mr.priorities.${mr.priority ?? 'normal'}`) },
        ...(mr.note ? [{ label: mr.overBoq ? t('stk.mr.overBoqNote') : t('stk.mr.note'), value: mr.note }] : []),
        ...(mr.overReason ? [{ label: t('stk.mr.overReason'), value: t(`stk.mr.overReasons.${mr.overReason}`) }] : []),
        ...(mr.picked
          ? [
              {
                label: t('stk.pick.done'),
                value: `${f.l(employeeById(mr.picked.by)?.name)} · ${f.date(mr.picked.at)}`
              }
            ]
          : []),
        ...(mr.decidedBy
          ? [
              {
                label: t('stk.mr.decidedBy'),
                value: `${f.l(employeeById(mr.decidedBy)?.name)}${mr.decisionNote ? ` · ${mr.decisionNote}` : ''}`
              }
            ]
          : []),
        // The site engineer follows the request's status; purchasing records are not his to read.
        ...(mayCall(role, 'procurement', 'listPurchaseRequests', true)
          ? [
              { label: t('chain.pr'), value: pr?.code ?? '—' },
              { label: t('chain.progress'), value: f.number(chainProgress(mr.id)) }
            ]
          : [])
      ]}
      links={[
        ...(mr.projectId ? [{ label: t('tech.mr.openProject'), to: `/projects/${mr.projectId}` }] : []),
        ...(pr ? [{ label: `${t('chain.pr')} ${pr.code}`, to: `/procurement/requests?open=${pr.id}` }] : [])
      ]}
      actions={
        <>
          <Button size="sm" icon={<PrinterIcon />} onClick={print}>
            {t('stk.print.action')}
          </Button>
          {actions ?? <MaterialRequestActions mr={mr} />}
        </>
      }
    >
      <OperationsChain mrId={mr.id} />
      <div>
        <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('recTech.lines')}</h3>
        <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {mr.lines.map((l) => (
            <MaterialLineRow key={l.id} mr={mr} line={l} seesStock={seesStock} />
          ))}
        </ul>
      </div>
      {mr.forms && mr.forms.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('srf.answers')}</h3>
          <SrfAnswersView forms={mr.forms} />
        </div>
      )}
    </RecordDetails>
  );
}
