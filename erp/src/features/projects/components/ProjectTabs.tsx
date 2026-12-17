import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { BaselineApprovalCard } from './BaselineApproval';
import { scheduleOpen } from '../baselineStatus';
import { useListLabel, useListOptions } from '../../../hooks/useFixedLists';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  CameraIcon,
  CheckIcon,
  DownloadIcon,
  FileTextIcon,
  HistoryIcon,
  PackageCheckIcon,
  PackagePlusIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UploadIcon
} from 'lucide-react';
import type { BoqItem } from '../../../types/domain';
import type {
  CostPosting,
  Project,
  ProjectDocument,
  ProjectIssue,
  PurchaseOrder,
  SiteReport
} from '../../../types/operations';

import { systemById } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { systemProgress } from '../../../utils/projects';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { FormDialog } from '../../../components/ui/FormDialog';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Timeline } from '../../../components/ui/Timeline';
import { useCostPostings, useMaterialRequests, useSiteReports } from '../../operations/api';
import { OperationsChain } from '../../operations/components/OperationsChain';
import { ProjectFinancialCard } from '../../finance/components/ProjectFinancialCard';
import { BoqBillingCard } from '../../finance/components/BoqBillingCard';
import { ProjectProfitabilityPanel } from '../../finance/components/ProjectProfitabilityPanel';
import { GanttChart } from './GanttChart';
import { ReadinessCard } from './ReadinessCard';
import { mayCall } from '../../../lib/accessPolicy';
import { TeamAssignmentCard } from './TeamAssignment';
import { MaterialPlanCard } from './MaterialPlanCard';
import { MaterialReconciliationCard } from './MaterialReconciliationCard';
import { ScheduleChangeDialog, ScheduleChangesCard } from './ScheduleChanges';
import { PlannedVsActualCard } from './PlannedVsActual';
import { LaborTimesheet } from './LaborTimesheet';
import { optimistic, useCommand } from '../../../lib/api/useCommand';
import { projectKeys } from '../../../lib/api/queryKeys';
import { projectsRepository } from '../../../features/projects/repository';
import { useEmployeeById, usePartnerList, usePurchaseOrderList } from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { SiteReceiptDialog } from '../../procurement/components/SiteReceiptDialog';
import { changeReasonSchema, milestoneSchema, projectDocumentSchema, projectIssueSchema } from '../schemas';
import { Badge } from '../../../components/ui/Badge';
import { Dialog } from '../../../components/ui/Dialog';
import { fileSize } from '../../../utils/readUpload';
import { PROJECT_DOCUMENT_ACCEPT, PROJECT_DOCUMENT_TYPES, sameDocumentTitle } from '../../../config/projectDocuments';
import { teamBlocker } from '../team';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { useOpenRecord } from '../useOpenRecord';

export function OverviewTab({ p }: { p: Project }) {
  const partners = usePartnerList();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const { canSeeCost, role } = usePermission();
  const postings = useCostPostings();
  const partner = (id: string) => {
    const x = partners.find((q) => q.id === id);
    return x ? f.l(x.name) : '—';
  };
  const facts: [string, string][] = [
    [t('projects.salesEngineer'), f.l(employeeById(p.ownerId)?.name)],
    [t('projects.consultant'), partner(p.consultantId)],
    [t('projects.contractor'), partner(p.contractorId)],
    [t('projects.start'), f.date(p.startDate)],
    [t('projects.col.end'), f.date(p.endDate)]
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {canSeeCost && (
        <div className="lg:col-span-3">
          <ProjectFinancialCard project={p} postings={(postings.data ?? []).filter((c) => c.projectId === p.id)} />
        </div>
      )}
      <Card className="lg:col-span-2">
        <CardHeader title={t('projects.bySystem')} />
        <ul className="space-y-3 px-5 pb-5">
          {p.systems.map((s) => {
            const v = systemProgress(p, s);
            return (
              <li key={s} className="text-[13px]">
                <div className="mb-1 flex justify-between">
                  <span className="text-fg-muted">{f.l(systemById[s].label)}</span>
                  <span className="tabular-nums">{f.percent(v)}</span>
                </div>
                <ProgressBar value={v} label={f.l(systemById[s].label)} />
              </li>
            );
          })}
        </ul>
      </Card>
      <Card>
        <CardHeader title={t('projects.details')} />
        <dl className="space-y-2.5 px-5 pb-5 text-[13px]">
          {facts.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <dt className="text-fg-subtle">{k}</dt>
              <dd className="text-end font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {mayCall(role, 'technical', 'listChecklists', true) && <ReadinessCard p={p} />}
    </div>
  );
}

export function ScheduleTab({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const canEdit = can('projects', 'edit');
  const [adding, setAdding] = useState(false);
  /** The move being asked for; its reason is given in the dialog. */
  const [moving, setMoving] = useState<{ phaseId: string; days: number } | null>(null);
  const add = useCommand(
    projectsRepository.addMilestone,
    ({ name, date, reason }: { name: string; date: string; reason?: string }) => ({ id: p.id, name, date, reason })
  );
  /** PRJ-03: after work started a milestone change waits for the Technical Manager, with its reason. */
  const approved = !scheduleOpen(p);
  const reasonField = approved
    ? [
        {
          name: 'reason' as const,
          label: t('projects.schedule.milestoneReason'),
          type: 'textarea' as const,
          required: true,
          full: true
        }
      ]
    : [];
  const changed = (fallback: string) => toast.success(approved ? t('projects.schedule.milestoneSent') : fallback);
  const [removing, setRemoving] = useState<string | null>(null);
  const toggle = useCommand(projectsRepository.toggleMilestone, (milestoneId: string) => ({ id: p.id, milestoneId }));
  const saveMilestone = useCommand(projectsRepository.updateMilestone);
  const removeMilestone = useCommand(projectsRepository.removeMilestone);
  const [editingMilestone, setEditingMilestone] = useState<Project['milestones'][number] | null>(null);
  const failed = (e: unknown) => toast.error(errorText(t, e));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-fg-subtle">{canEdit ? t('gantt.hint') : t('gantt.readOnly')}</p>
        <Button
          size="sm"
          icon={<PlusIcon />}
          disabledReason={canEdit ? undefined : t('common.noPermission')}
          onClick={() => setAdding(true)}
        >
          {t('gantt.addMilestone')}
        </Button>
      </div>
      <BaselineApprovalCard p={p} />
      <GanttChart project={p} editable={canEdit} onReschedule={(phaseId, days) => setMoving({ phaseId, days })} />
      {moving && <ScheduleChangeDialog p={p} start={moving} onClose={() => setMoving(null)} />}
      <ScheduleChangesCard p={p} canEdit={canEdit} onChange={() => setMoving({ phaseId: 'project', days: 1 })} />

      <PlannedVsActualCard projectId={p.id} />

      <Card>
        <CardHeader title={t('gantt.milestones')} />
        <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
          {p.milestones.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2">
              <span className={m.done ? 'text-fg-subtle line-through' : ''}>{f.l(m.name)}</span>
              <span className="flex items-center gap-3">
                <span className="text-xs tabular-nums text-fg-subtle">{f.date(m.date)}</span>
                <Button
                  size="xs"
                  variant="ghost"
                  icon={<CheckIcon />}
                  disabledReason={canEdit ? undefined : t('common.noPermission')}
                  onClick={() => toggle.mutate(m.id, { onError: failed })}
                >
                  {m.done ? t('gantt.reopen') : t('gantt.complete')}
                </Button>
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('opsForms.milestone.edit')}
                  disabledReason={canEdit ? undefined : t('common.noPermission')}
                  onClick={() => setEditingMilestone(m)}
                >
                  <PencilIcon />
                </Button>
                {!m.done && (
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={t('opsForms.milestone.remove')}
                    disabledReason={canEdit ? undefined : t('common.noPermission')}
                    loading={removeMilestone.pendingInputs.some((v) => v.milestoneId === m.id)}
                    onClick={() =>
                      approved
                        ? setRemoving(m.id)
                        : removeMilestone.mutate(
                            { id: p.id, milestoneId: m.id },
                            { onSuccess: () => toast.success(t('opsForms.milestone.removed')), onError: failed }
                          )
                    }
                  >
                    <Trash2Icon />
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <FormDialog
        schema={milestoneSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('gantt.addMilestone')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        fields={[
          { name: 'name', label: t('gantt.milestoneName'), required: true, full: true },
          { name: 'date', label: t('gantt.date'), type: 'date', required: true, full: true },
          ...reasonField
        ]}
        onSubmit={(v) =>
          add.mutate(
            { name: v.name, date: new Date(v.date).toISOString(), reason: v.reason || undefined },
            {
              onSuccess: () => {
                changed(t('common.created'));
                setAdding(false);
              },
              onError: failed
            }
          )
        }
      />
      <FormDialog
        key={editingMilestone?.id ?? 'none'}
        schema={milestoneSchema}
        serverError={saveMilestone.error}
        open={editingMilestone !== null}
        onClose={() => setEditingMilestone(null)}
        title={t('opsForms.milestone.edit')}
        submitLabel={t('common.save')}
        busy={saveMilestone.isPending}
        initial={
          editingMilestone ? { name: f.l(editingMilestone.name), date: editingMilestone.date.slice(0, 10) } : undefined
        }
        fields={[
          { name: 'name', label: t('gantt.milestoneName'), required: true, full: true },
          { name: 'date', label: t('gantt.date'), type: 'date', required: true, full: true },
          ...reasonField
        ]}
        onSubmit={(v) =>
          editingMilestone &&
          saveMilestone.mutate(
            { id: p.id, milestoneId: editingMilestone.id, name: v.name, date: v.date, reason: v.reason || undefined },
            {
              onSuccess: () => {
                changed(t('common.updated'));
                setEditingMilestone(null);
              },
              onError: failed
            }
          )
        }
      />
      <FormDialog
        key={removing ?? 'none-removing'}
        schema={changeReasonSchema}
        serverError={removeMilestone.error}
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={t('projects.schedule.removeMilestoneTitle')}
        submitLabel={t('opsForms.milestone.remove')}
        submitTone="danger"
        busy={removeMilestone.isPending}
        fields={[
          { name: 'reason', label: t('projects.schedule.holdReason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          removing &&
          removeMilestone.mutate(
            { id: p.id, milestoneId: removing, reason: v.reason },
            {
              onSuccess: () => {
                changed(t('opsForms.milestone.removed'));
                setRemoving(null);
              },
              onError: failed
            }
          )
        }
      />
    </div>
  );
}

export function TeamTab({ p }: { p: Project }) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const people: [string, string][] = [
    [t('projects.col.pm'), p.pmId],
    [t('projects.engineer'), p.engineerId],
    [t('projects.supervisor'), p.supervisorId],
    ...p.technicianIds.map((id): [string, string] => [t('projects.technician'), id])
  ];
  return (
    <div className="space-y-4">
      <TeamAssignmentCard p={p} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {people.map(([role, id], i) => {
          const e = employeeById(id);
          return (
            <Card key={`${id}-${i}`} className="flex items-center gap-3 p-4">
              <Avatar name={f.l(e?.name)} seed={e?.id} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium">{f.l(e?.name)}</p>
                <p className="truncate text-xs text-fg-subtle">
                  {role} · {f.l(e?.title)}
                </p>
                <p dir="ltr" className="text-start text-[11px] text-fg-subtle">
                  {e?.phone}
                </p>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function MaterialsTab({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, canSeeCost, user } = usePermission();
  const k = useColumnKit<BoqItem>();
  const requests = useMaterialRequests();
  const own = (requests.data ?? []).filter((m) => m.projectId === p.id);
  const orders = usePurchaseOrderList();
  const siteOrders = orders.filter(
    (o) => o.projectId === p.id && o.directToSite && o.status === 'approved' && o.delivery !== 'delivered'
  );
  /** The site team confirms what physically arrived; this needs no stock permission. */
  const onSiteTeam = user.id === p.pmId || user.id === p.engineerId || p.technicianIds.includes(user.id);
  const [confirming, setConfirming] = useState<PurchaseOrder | null>(null);
  const teamBlocked = teamBlocker(p);
  const boqItem = useOpenRecord(p.boqItems);

  const columns = useMemo<ColumnDef<BoqItem>[]>(
    () => [
      k.text('name', t('materials.col.name'), (r) => f.l(r.name), true),
      k.label(
        'system',
        t('materials.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system].label)
      ),
      k.text('brand', t('materials.col.brand'), (r) => r.brand),
      k.code(t('materials.col.model'), (r) => r.model, 'model'),
      k.number('qty', t('boq.col.qty'), (r) => r.qty),
      ...(canSeeCost ? [k.money('cost', t('materials.col.cost'), (r) => r.unitCost)] : [])
    ],

    [k, f, t, canSeeCost]
  );

  return (
    <div className="space-y-4">
      <Card className="px-5 py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('projects.materialChain')}</h3>
          {can('technical', 'create') && teamBlocked && (
            <span className="text-xs text-fg-subtle">{t(teamBlocked)}</span>
          )}
          {can('technical', 'create') && !teamBlocked && (
            <Link
              to="/technical/material-requests"
              search={{ project: p.id }}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline"
            >
              <PackagePlusIcon className="size-4" />
              {t('tech.mr.new')}
            </Link>
          )}
        </div>
        {requests.isError ? (
          <ErrorState onRetry={() => void requests.refetch()} />
        ) : requests.isLoading ? (
          <Skeleton className="h-16 w-full rounded-xl" />
        ) : own.length === 0 ? (
          <p className="text-[13px] text-fg-subtle">{t('projects.noMaterialRequests')}</p>
        ) : (
          <div className="space-y-2">
            {own.map((m) => (
              <OperationsChain key={m.id} mrId={m.id} />
            ))}
          </div>
        )}
      </Card>
      <MaterialPlanCard p={p} />
      <MaterialReconciliationCard projectId={p.id} />
      <SiteReceiptDialog order={confirming} onClose={() => setConfirming(null)} />
      {siteOrders.length > 0 && (
        <Card className="px-5 py-4">
          <h3 className="mb-3 text-sm font-semibold">{t('proc.directToSite')}</h3>
          <ul className="space-y-2">
            {siteOrders.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3 text-[13px]"
              >
                <span>
                  <Link
                    to="/procurement/orders"
                    search={{ po: o.id }}
                    className="font-mono text-accent hover:underline"
                  >
                    {o.code}
                  </Link>
                  <span className="ms-2 text-fg-subtle">
                    {o.lines.map((line) => `${f.l(line.name)} × ${line.qty - line.received}`).join(' · ')}
                  </span>
                </span>
                <Button
                  size="xs"
                  icon={<PackageCheckIcon />}
                  disabledReason={onSiteTeam ? undefined : t('proc.directSite.siteTeamOnly')}
                  onClick={() => setConfirming(o)}
                >
                  {t('proc.confirmSiteReceipt')}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="overflow-hidden">
        <CardHeader title={t('projects.boqItems')} subtitle={p.boqCode} />
        <DataTable<BoqItem>
          flush
          data={p.boqItems}
          columns={columns}
          getRowId={(r) => r.id}
          exportName={`${p.code}-boq`}
          exportTitle={p.boqCode}
          canExport={can('projects', 'export')}
          onRowClick={boqItem.open}
        />
      </Card>
      <RecordDetails
        open={boqItem.record !== null}
        onClose={boqItem.close}
        title={boqItem.record ? `${boqItem.record.brand} ${boqItem.record.model}` : ''}
        subtitle={boqItem.record ? f.l(boqItem.record.name) : undefined}
        fields={
          boqItem.record
            ? [
                { label: t('materials.col.system'), value: f.l(systemById[boqItem.record.system].label) },
                { label: t('materials.col.brand'), value: boqItem.record.brand },
                { label: t('materials.col.model'), value: <span className="font-mono">{boqItem.record.model}</span> },
                { label: t('boq.col.qty'), value: f.number(boqItem.record.qty) },
                ...(canSeeCost
                  ? [
                      { label: t('materials.col.cost'), value: f.money(boqItem.record.unitCost) },
                      { label: t('recProj.lineTotal'), value: f.money(boqItem.record.unitCost * boqItem.record.qty) }
                    ]
                  : []),
                { label: t('projects.boqItems'), value: p.boqCode }
              ]
            : []
        }
        links={[{ label: t('tech.mr.title'), to: `/technical/material-requests?project=${p.id}` }]}
      />
    </div>
  );
}

export function FinancialsTab({ p }: { p: Project }) {
  const { t } = useTranslation();
  const k = useColumnKit<CostPosting>();
  const { data, isLoading, isError, refetch } = useCostPostings();
  const own = useMemo(() => (data ?? []).filter((c) => c.projectId === p.id), [data, p.id]);
  const f = useFormat();
  const posting = useOpenRecord(own);
  const columns = useMemo<ColumnDef<CostPosting>[]>(
    () => [
      k.code(t('fin.entry'), (r) => r.code),
      k.code(t('fin.source'), (r) => r.sourceCode, 'source'),
      k.money('amount', t('fin.amount'), (r) => r.amount),
      k.date('date', t('fin.date'), (r) => r.date),
      k.status('status', t('fin.status'), (r) => r.status)
    ],

    [k, t]
  );

  return (
    <div className="space-y-4">
      <p className="text-xs text-fg-subtle">{t('fin.readOnly')}</p>
      <ProjectFinancialCard project={p} postings={own} />
      <BoqBillingCard projectId={p.id} />
      <ProjectProfitabilityPanel projectId={p.id} title={p.code} />
      <LaborTimesheet projectId={p.id} embedded />
      <Card className="overflow-hidden">
        <CardHeader title={t('fin.postings')} subtitle={t('fin.postingsSub')} />
        <DataTable<CostPosting>
          flush
          data={own}
          columns={columns}
          getRowId={(r) => r.id}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          exportName={`${p.code}-costs`}
          exportTitle={t('fin.postings')}
          onRowClick={posting.open}
          emptyState={<EmptyState icon={FileTextIcon} title={t('fin.empty')} />}
        />
      </Card>
      <RecordDetails
        open={posting.record !== null}
        onClose={posting.close}
        title={posting.record ? `${posting.record.code} · ${posting.record.sourceCode}` : ''}
        subtitle={posting.record ? <StatusBadge status={posting.record.status} /> : undefined}
        fields={
          posting.record
            ? [
                { label: t('fin.entry'), value: <span className="font-mono">{posting.record.code}</span> },
                { label: t('fin.source'), value: <span className="font-mono">{posting.record.sourceCode}</span> },
                { label: t('recProj.sourceType'), value: t(`recProj.sourceTypes.${posting.record.sourceType}`) },
                { label: t('fin.amount'), value: f.money(posting.record.amount) },
                { label: t('fin.date'), value: f.date(posting.record.date) },
                { label: t('projects.col.code'), value: p.code }
              ]
            : []
        }
      />
    </div>
  );
}

export function DocumentsTab({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const employeeById = useEmployeeById();
  const k = useColumnKit<ProjectDocument>();
  const upload = useCommand(projectsRepository.addDocument);
  /** The upload form: a new document, or the next revision of one (`of` is its latest revision). */
  const [uploading, setUploading] = useState<{ of?: ProjectDocument } | null>(null);
  const [historyOf, setHistoryOf] = useState<ProjectDocument | null>(null);
  const canEdit = can('projects', 'edit');
  const noAccess = t('common.noPermission');
  // Names, order and on/off of document types come from Settings › Fixed lists.
  const docTypeLabel = useListLabel('projectDocTypes');
  const docTypeOptions = useListOptions('projectDocTypes');
  const typeLabel = (type: string) => docTypeLabel(type, t(`opsForms.doc.types.${type}`));
  // One row per document: its latest revision. The earlier ones are in its history.
  const latest = useMemo(
    () =>
      p.documents.filter(
        (doc) => !p.documents.some((d) => sameDocumentTitle(d.title, doc.title) && d.version > doc.version)
      ),
    [p.documents]
  );
  const docRecord = useOpenRecord(p.documents);
  const viewed = docRecord.record;
  const revisions = historyOf
    ? p.documents.filter((d) => sameDocumentTitle(d.title, historyOf.title)).sort((a, b) => b.version - a.version)
    : [];

  const columns = useMemo<ColumnDef<ProjectDocument>[]>(
    () => [
      k.text('title', t('opsForms.doc.title'), (r) => r.title, true),
      k.label(
        'type',
        t('opsForms.doc.type'),
        (r) => r.type,
        (r) => t(`opsForms.doc.types.${r.type}`)
      ),
      k.number('version', t('opsForms.doc.revision'), (r) => r.version),
      k.text('name', t('opsForms.doc.fileName'), (r) => r.name),
      k.date('documentDate', t('opsForms.doc.documentDate'), (r) => r.documentDate),
      k.employee('by', t('client360.col.uploadedBy'), (r) => r.by),
      k.date('date', t('opsForms.doc.uploadedAt'), (r) => r.date),
      k.actions((r) => (
        <div className="flex justify-end gap-1">
          <DocumentDownload doc={r} />
          <Button size="xs" variant="ghost" icon={<HistoryIcon />} onClick={() => setHistoryOf(r)}>
            {t('opsForms.doc.history')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            icon={<UploadIcon />}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() => setUploading({ of: r })}
          >
            {t('opsForms.doc.newRevision')}
          </Button>
        </div>
      ))
    ],

    [k, t, canEdit, noAccess]
  );
  const of = uploading?.of;
  return (
    <div className="space-y-3">
      <Button
        size="sm"
        icon={<UploadIcon />}
        disabledReason={canEdit ? undefined : noAccess}
        onClick={() => setUploading({})}
      >
        {t('opsForms.doc.upload')}
      </Button>
      <DataTable<ProjectDocument>
        data={latest}
        columns={columns}
        getRowId={(r) => r.id}
        exportName={`${p.code}-documents`}
        onRowClick={docRecord.open}
        filters={[
          {
            columnId: 'type',
            label: t('opsForms.doc.type'),
            options: PROJECT_DOCUMENT_TYPES.map((v) => ({ value: v, label: typeLabel(v) }))
          }
        ]}
        emptyState={<EmptyState icon={FileTextIcon} title={t('projects.noDocuments')} />}
      />

      <RecordDetails
        open={viewed !== null}
        onClose={docRecord.close}
        title={viewed?.title ?? ''}
        subtitle={viewed ? t('opsForms.doc.revisionShort', { n: f.number(viewed.version) }) : undefined}
        fields={
          viewed
            ? [
                { label: t('opsForms.doc.type'), value: typeLabel(viewed.type) },
                { label: t('opsForms.doc.revision'), value: f.number(viewed.version) },
                {
                  label: t('opsForms.doc.fileName'),
                  value: `${viewed.name}${viewed.file ? ` · ${fileSize(viewed.file.size)}` : ''}`
                },
                { label: t('opsForms.doc.documentDate'), value: f.date(viewed.documentDate) },
                { label: t('client360.col.uploadedBy'), value: f.l(employeeById(viewed.by)?.name) },
                { label: t('opsForms.doc.uploadedAt'), value: f.date(viewed.date) },
                ...(viewed.notes ? [{ label: t('opsForms.doc.notes'), value: viewed.notes, full: true }] : [])
              ]
            : []
        }
        actions={
          viewed && (
            <>
              <DocumentDownload doc={viewed} />
              <Button
                size="sm"
                variant="ghost"
                icon={<HistoryIcon />}
                onClick={() => {
                  setHistoryOf(viewed);
                  docRecord.close();
                }}
              >
                {t('opsForms.doc.history')}
              </Button>
              <Button
                size="sm"
                icon={<UploadIcon />}
                disabledReason={canEdit ? undefined : noAccess}
                onClick={() => {
                  setUploading({ of: viewed });
                  docRecord.close();
                }}
              >
                {t('opsForms.doc.newRevision')}
              </Button>
            </>
          )
        }
      />

      <FormDialog
        key={uploading ? `upload-${of?.id ?? 'new'}` : 'closed'}
        schema={projectDocumentSchema}
        serverError={upload.error}
        open={uploading !== null}
        onClose={() => setUploading(null)}
        title={of ? t('opsForms.doc.newRevision') : t('opsForms.doc.upload')}
        description={of ? t('opsForms.doc.newRevisionOf', { n: of.version + 1, title: of.title }) : p.code}
        submitLabel={t('projects.upload')}
        busy={upload.isPending}
        initial={{
          type: of?.type ?? '',
          title: of?.title ?? '',
          documentDate: new Date().toISOString().slice(0, 10)
        }}
        fields={[
          {
            name: 'type',
            label: t('opsForms.doc.type'),
            type: 'select',
            required: true,
            options: docTypeOptions.filter((o) => (PROJECT_DOCUMENT_TYPES as readonly string[]).includes(o.value))
          },
          { name: 'documentDate', label: t('opsForms.doc.documentDate'), type: 'date', required: true },
          {
            name: 'title',
            label: t('opsForms.doc.title'),
            required: true,
            full: true,
            hint: t('opsForms.doc.titleHint')
          },
          {
            name: 'file',
            label: t('opsForms.doc.file'),
            type: 'file',
            accept: PROJECT_DOCUMENT_ACCEPT,
            required: true,
            full: true,
            hint: t('opsForms.doc.fileHint')
          },
          { name: 'notes', label: t('opsForms.doc.notes'), type: 'textarea' }
        ]}
        onSubmit={(v) =>
          upload.mutate(
            {
              id: p.id,
              type: v.type,
              title: v.title,
              documentDate: v.documentDate,
              notes: v.notes || undefined,
              file: { name: v.file.name, type: v.file.type, size: v.file.size, url: v.file.dataUrl }
            },
            {
              onSuccess: (doc) => {
                toast.success(
                  doc.version > 1
                    ? t('opsForms.doc.uploadedRevision', { title: doc.title, n: doc.version })
                    : t('opsForms.doc.uploaded', { name: doc.title })
                );
                setUploading(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <Dialog
        open={historyOf !== null}
        onClose={() => setHistoryOf(null)}
        title={t('opsForms.doc.history')}
        description={historyOf ? t('opsForms.doc.historyOf', { title: historyOf.title }) : undefined}
      >
        <ul className="divide-y divide-line rounded-lg border border-line">
          {revisions.map((doc, i) => (
            <li key={doc.id} className="flex items-start gap-3 px-3 py-2.5 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {t('opsForms.doc.revisionShort', { n: f.number(doc.version) })}
                  <span className="text-xs font-normal text-fg-muted">{typeLabel(doc.type)}</span>
                  {i === 0 && <Badge tone="success">{t('opsForms.doc.latest')}</Badge>}
                </span>
                <span className="block truncate text-xs text-fg-subtle">
                  {doc.name}
                  {doc.file ? ` · ${fileSize(doc.file.size)}` : ''} · {f.date(doc.documentDate)} ·{' '}
                  {f.l(employeeById(doc.by)?.name)} · {f.date(doc.date)}
                </span>
                {doc.notes && <span className="mt-0.5 block text-xs text-fg-muted">{doc.notes}</span>}
              </span>
              <DocumentDownload doc={doc} />
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}

/** Downloads the stored file of a document revision; older demo records have none. */
function DocumentDownload({ doc }: { doc: ProjectDocument }) {
  const { t } = useTranslation();
  if (!doc.file)
    return (
      <Button size="xs" variant="ghost" icon={<DownloadIcon />} disabledReason={t('opsForms.doc.noFile')}>
        {t('opsForms.doc.download')}
      </Button>
    );
  return (
    <a
      href={doc.file.url}
      download={doc.name}
      className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-fg-muted hover:bg-surface-2 hover:text-fg"
    >
      <DownloadIcon className="size-3.5" />
      {t('opsForms.doc.download')}
    </a>
  );
}

export function SiteReportsTab({ p }: { p: Project }) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const { data, isLoading, isError, refetch } = useSiteReports();
  const own: SiteReport[] = (data ?? []).filter((r) => r.projectId === p.id);
  const report = useOpenRecord(own);
  const viewed = report.record;
  if (isError)
    return (
      <Card>
        <ErrorState onRetry={() => void refetch()} />
      </Card>
    );
  if (isLoading) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (own.length === 0)
    return (
      <Card>
        <EmptyState icon={CameraIcon} title={t('tech.reports.emptyTitle')} description={t('tech.reports.emptyBody')} />
      </Card>
    );
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {own.map((r) => (
        <Card
          key={r.id}
          role="button"
          tabIndex={0}
          aria-label={r.code}
          onClick={() => report.open(r)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') report.open(r);
          }}
          className="cursor-pointer p-4 transition-colors hover:border-line-strong"
        >
          <div className="flex items-center justify-between text-xs text-fg-subtle">
            <span className="font-mono">{r.code}</span>
            <span>{f.date(r.date)}</span>
          </div>
          <p className="mt-1.5 text-[13px]">{f.l(r.summary)}</p>
          <p className="mt-1 text-xs text-fg-subtle">
            {f.l(employeeById(r.authorId)?.name)} ·{' '}
            {t('tech.reports.crewHours', { crew: f.number(r.crew), hours: f.number(r.hours) })}
          </p>
          {r.photos.length > 0 && (
            <div className="mt-2 flex gap-1.5">
              {r.photos.map((src) => (
                <img key={src} src={src} alt="" className="size-14 rounded-md object-cover" />
              ))}
            </div>
          )}
        </Card>
      ))}
      <RecordDetails
        open={viewed !== null}
        onClose={report.close}
        title={viewed ? `${viewed.code} · ${p.code}` : ''}
        subtitle={viewed ? f.date(viewed.date) : undefined}
        fields={
          viewed
            ? [
                { label: t('tech.reports.author'), value: f.l(employeeById(viewed.authorId)?.name) },
                { label: t('tech.reports.date'), value: f.date(viewed.date) },
                { label: t('tech.reports.crew'), value: f.number(viewed.crew) },
                { label: t('tech.reports.hours'), value: f.number(viewed.hours) },
                { label: t('tech.reports.summary'), value: f.l(viewed.summary), full: true }
              ]
            : []
        }
        links={viewed ? [{ label: t('tech.reports.title'), to: `/technical/site-reports?open=${viewed.id}` }] : []}
      >
        {viewed && viewed.photos.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('tech.reports.photos')}</h3>
            <div className="flex flex-wrap gap-2">
              {viewed.photos.map((src) => (
                <img key={src} src={src} alt="" className="size-28 rounded-md object-cover" />
              ))}
            </div>
          </div>
        )}
      </RecordDetails>
    </div>
  );
}

export function IssuesTab({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const k = useColumnKit<ProjectIssue>();
  const [adding, setAdding] = useState(false);
  const add = useCommand(projectsRepository.addIssue, (entry: Omit<ProjectIssue, 'id' | 'code'>) => ({
    id: p.id,
    entry
  }));
  const close = useCommand(
    projectsRepository.setIssueStatus,
    (issueId: string) => ({ id: p.id, issueId, status: 'resolved' as const }),
    {
      optimistic: [
        optimistic<Project, string>(projectKeys.detail(p.id), (row, issueId) => ({
          ...row,
          issues: row.issues.map((x) => (x.id === issueId ? { ...x, status: 'resolved' } : x))
        }))
      ]
    }
  );
  const canEdit = can('projects', 'edit');
  const employeeById = useEmployeeById();
  const issue = useOpenRecord(p.issues);
  const viewed = issue.record;
  const columns = useMemo<ColumnDef<ProjectIssue>[]>(
    () => [
      k.code(t('projects.issue.code'), (r) => r.code),
      k.label(
        'kind',
        t('projects.issue.kind'),
        (r) => r.kind,
        (r) => t(`projects.issue.${r.kind}`)
      ),
      k.text('title', t('projects.issue.title'), (r) => f.l(r.title), true),
      k.status('severity', t('projects.issue.severity'), (r) => r.severity),
      k.status('status', t('projects.issue.status'), (r) => r.status),
      k.employee('owner', t('projects.issue.owner'), (r) => r.ownerId),
      k.date('date', t('projects.issue.date'), (r) => r.date),
      k.actions((r) =>
        r.status === 'resolved' ? null : (
          <Button
            size="xs"
            icon={<CheckIcon />}
            disabledReason={canEdit ? undefined : t('common.noPermission')}
            onClick={() => close.mutate(r.id, { onError: (error) => toast.error(errorText(t, error)) })}
          >
            {t('projects.issue.resolve')}
          </Button>
        )
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit]
  );
  return (
    <div className="space-y-3">
      <Button
        size="sm"
        icon={<PlusIcon />}
        disabledReason={canEdit ? undefined : t('common.noPermission')}
        onClick={() => setAdding(true)}
      >
        {t('projects.issue.new')}
      </Button>
      <DataTable<ProjectIssue>
        data={p.issues}
        columns={columns}
        getRowId={(r) => r.id}
        exportName={`${p.code}-issues`}
        onRowClick={issue.open}
        filters={[
          {
            columnId: 'kind',
            label: t('projects.issue.kind'),
            options: ['issue', 'risk'].map((v) => ({ value: v, label: t(`projects.issue.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={TriangleAlertIcon} title={t('projects.issue.empty')} />}
      />
      <RecordDetails
        open={viewed !== null}
        onClose={issue.close}
        title={viewed ? `${viewed.code} · ${f.l(viewed.title)}` : ''}
        subtitle={viewed ? <StatusBadge status={viewed.status} /> : undefined}
        fields={
          viewed
            ? [
                { label: t('projects.issue.kind'), value: t(`projects.issue.${viewed.kind}`) },
                { label: t('projects.issue.severity'), value: <StatusBadge status={viewed.severity} /> },
                { label: t('projects.issue.owner'), value: f.l(employeeById(viewed.ownerId)?.name) },
                { label: t('projects.issue.date'), value: f.date(viewed.date) },
                { label: t('projects.col.code'), value: p.code }
              ]
            : []
        }
        actions={
          viewed && viewed.status !== 'resolved' ? (
            <Button
              size="sm"
              icon={<CheckIcon />}
              disabledReason={canEdit ? undefined : t('common.noPermission')}
              loading={close.isPending}
              onClick={() =>
                close.mutate(viewed.id, {
                  onSuccess: issue.close,
                  onError: (error) => toast.error(errorText(t, error))
                })
              }
            >
              {t('projects.issue.resolve')}
            </Button>
          ) : undefined
        }
      />

      <FormDialog
        schema={projectIssueSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('projects.issue.new')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        fields={[
          { name: 'title', label: t('projects.issue.title'), required: true, full: true },
          {
            name: 'kind',
            label: t('projects.issue.kind'),
            type: 'select',
            required: true,
            options: ['issue', 'risk'].map((v) => ({ value: v, label: t(`projects.issue.${v}`) }))
          },
          {
            name: 'severity',
            label: t('projects.issue.severity'),
            type: 'select',
            required: true,
            options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        onSubmit={(v) =>
          add.mutate(
            {
              title: { en: v.title, ar: v.title },
              kind: v.kind as ProjectIssue['kind'],
              severity: v.severity as ProjectIssue['severity'],
              status: 'open',
              ownerId: user.id,
              date: new Date().toISOString()
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}

export function TimelineTab({ p }: { p: Project }) {
  const employeeById = useEmployeeById();
  const f = useFormat();
  return (
    <Card className="p-5">
      <Timeline
        items={p.events.map((e) => ({
          id: e.id,
          actor: f.l(employeeById(e.actorId)?.name),
          actorId: e.actorId,
          action: f.l(e.action),
          target: e.target,
          time: e.time,
          dept: e.dept
        }))}
      />
    </Card>
  );
}

export function HealthBadges({ p }: { p: Project }) {
  return (
    <>
      <StatusBadge status={p.status} />
      <StatusBadge status={p.health} />
    </>
  );
}
