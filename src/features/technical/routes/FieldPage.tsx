import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/api/errorText';
import { toast } from 'sonner';
import {
  CameraIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  LogInIcon,
  LogOutIcon,
  MapPinIcon,
  PackageCheckIcon,
  SmartphoneIcon
} from 'lucide-react';

import { systemById } from '../../../config/systems';
import { useBothLanguages } from '../../../hooks/useBothLanguages';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { systemProgress } from '../../../utils/projects';
import { Badge } from '../../../components/ui/Badge';
import { FormDialog } from '../../../components/ui/FormDialog';
import { executedQtySchema } from '../../projects/schemas';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Select } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useChecklists, useProjects, usePurchaseOrders, useSiteVisits, useTasks } from '../../operations/api';
import { readPhotos } from '../../../utils/readPhotos';
import { currentTime } from '../../../lib/dates';
import { i18n } from '../../../lib/i18n';
import { optimistic, useCommand } from '../../../lib/api/useCommand';
import { taskKeys } from '../../../lib/api/queryKeys';
import { projectsRepository } from '../../../features/projects/repository';
import { technicalRepository } from '../../../features/technical/repository';
import { SiteReceiptDialog } from '../../procurement/components/SiteReceiptDialog';
import type { PurchaseOrder } from '../../../types/operations';
import type { SiteVisit, TechTask } from '../../../types/operations';
import { visitCorrectionSchema } from '../schemas';
import { useClientById, useFeature, useProjectCode, useProjectList } from '../../../hooks/useLookups';
import { teamBlocker } from '../../projects/team';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { TaskDetails } from '../components/TechnicalRecordDetails';
import { OfflineBar } from '../components/OfflineBar';
import { RegisterDeviceButton } from '../../service/components/RegisterDeviceButton';
import { SiteIssuesCard } from '../components/SiteIssuesCard';
import { RouteCard } from '../components/RouteCard';
import { useTickets } from '../../backoffice/api';
import { clientSite } from '../../maps/sites';
import { useFieldCommand, useFieldOutbox } from '../fieldOutbox';

/** Simplified phone layout for technicians on site. */
export function FieldPage() {
  useBothLanguages();
  const codeOf = useProjectCode();
  const allProjects = useProjectList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const tasks = useTasks();
  const projects = useProjects();
  const visits = useSiteVisits();
  const lists = useChecklists();
  const orders = usePurchaseOrders();
  const tickets = useTickets();
  const clientById = useClientById();
  const [picked, setPicked] = useState('');
  const [recording, setRecording] = useState(false);
  const [correcting, setCorrecting] = useState<SiteVisit | null>(null);
  const [openTask, setOpenTask] = useRecordParam();
  const correct = useCommand(technicalRepository.correctVisit);
  const start = useCommand(technicalRepository.checkIn, (projectId: string) => ({ employeeId: user.id, projectId }));
  const finish = useCommand<{ employeeId: string }, null, void>(technicalRepository.checkOut, () => ({
    employeeId: user.id
  }));
  // NFR-06: site updates work without signal; they wait on the phone and are sent when it is back online.
  const { online } = useFieldOutbox();
  const offlineReason = online ? undefined : t('offline.needsSignal');
  const taskCode = (id: string) => (tasks.data ?? []).find((x) => x.id === id)?.code ?? id;
  const done = useFieldCommand(
    'moveTask',
    technicalRepository.moveTask,
    (id: string) => ({ key: 'offline.op.taskDone', params: { code: taskCode(id) } }),
    (id: string) => ({ id, status: 'done' as const }),
    {
      optimistic: [
        optimistic<TechTask[], string>(taskKeys.list(), (rows, id) =>
          rows.map((x) => (x.id === id ? { ...x, status: 'done' } : x))
        )
      ]
    }
  );
  const report = useFieldCommand(
    'addReport',
    technicalRepository.addReport,
    ({ photos }: { projectId: string; photos: string[] }) => ({
      key: 'offline.op.photos',
      params: { n: String(photos.length) }
    }),
    ({ projectId, photos }: { projectId: string; photos: string[] }) => ({
      projectId,
      authorId: user.id,
      date: new Date().toISOString(),
      summary: { en: i18n.getFixedT('en')('tech.fieldPhotos'), ar: i18n.getFixedT('ar')('tech.fieldPhotos') },
      crew: 1,
      hours: 8,
      photos
    })
  );
  const progress = useFieldCommand(
    'setAreaProgress',
    projectsRepository.setAreaProgress,
    ({ projectId, percent }: { projectId: string; percent: number }) => ({
      key: 'offline.op.progress',
      params: { code: codeOf(projectId), percent: String(percent) }
    }),
    ({
      projectId,
      areaId,
      percent,
      boqItemId,
      executedQty
    }: {
      projectId: string;
      areaId: string;
      percent: number;
      boqItemId?: string;
      executedQty?: number;
    }) => ({
      id: projectId,
      areaId,
      percent,
      boqItemId,
      executedQty
    })
  );
  const check = useFieldCommand(
    'setCheckItem',
    technicalRepository.setCheckItem,
    ({ label }: { id: string; itemId: string; label: string }) => ({
      key: 'offline.op.checkItem',
      params: { item: label }
    }),
    ({ id, itemId }: { id: string; itemId: string; label: string }) => ({ id, itemId, state: 'pass' as const })
  );
  // UX-01: receiving materials moves stock and posts its cost to the project, so it is never kept offline.
  const [confirming, setConfirming] = useState<PurchaseOrder | null>(null);

  const mine = (tasks.data ?? []).filter((x) => x.assigneeId === user.id && x.status !== 'done');
  const today = mine.filter((x) => new Date(x.due).getTime() <= currentTime() + 86_400_000);
  const myProjects = (projects.data ?? []).filter((p) => p.technicianIds.includes(user.id) && p.status !== 'completed');
  const list = myProjects.length
    ? myProjects
    : (projects.data ?? []).filter((p) => p.status === 'execution').slice(0, 5);
  const visit = (visits.data ?? []).find((v) => v.employeeId === user.id && !v.checkOut);
  const recentVisits = (visits.data ?? [])
    .filter((v) => v.employeeId === user.id)
    .sort((a, b) => b.checkIn.localeCompare(a.checkIn))
    .slice(0, 5);
  const hhmm = (iso: string) =>
    new Intl.DateTimeFormat(f.locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  /** Local HH:MM for the correction form. */
  const timeOf = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const dayOf = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const projectId = visit?.projectId ?? picked ?? '';
  const p = list.find((x) => x.id === (projectId || list[0]?.id)) ?? allProjects.find((x) => x.id === projectId);
  const openCheck = (lists.data ?? []).find((c) => c.projectId === p?.id && c.items.some((i) => i.state === 'pending'));
  const nextItem = openCheck?.items.find((i) => i.state === 'pending');
  const siteOrders = (orders.data ?? []).filter(
    (order) => order.projectId === p?.id && order.directToSite && order.delivery !== 'delivered'
  );
  const canEdit = can('technical', 'edit');
  /** Site work waits for the Technical Manager to approve the project team. */
  const teamBlocked = p ? teamBlocker(p) : undefined;
  const siteReason = !canEdit ? t('common.noPermission') : teamBlocked ? t(teamBlocked) : undefined;
  const ok = () => toast.success(t('common.updated'));
  const failed = (e: unknown) => toast.error(errorText(t, e));
  const submitted = () => toast.success(t('projects.progress.submitted'));
  const pendingReports = p?.progressSubmissions.filter((s) => s.status === 'pending').length ?? 0;
  // INT-04: today's sites — the projects of today's tasks and the open service tickets assigned to me. Shown only
  // while Settings › Features has maps on (HR-06 / INT-02: no GPS or map service for now).
  const mapsOn = useFeature('maps');
  const routeProjects = [...new Set(today.map((x) => x.projectId))]
    .map((id) => (projects.data ?? []).find((x) => x.id === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
  const routeTickets = (tickets.data ?? []).filter(
    (x) => x.techId === user.id && (x.status === 'assigned' || x.status === 'inProgress')
  );
  const visitProject = visit ? allProjects.find((x) => x.id === visit.projectId) : undefined;
  const routeStart = visitProject ? (clientSite(clientById(visitProject.clientId))?.point ?? null) : null;

  if (tasks.isError || projects.isError)
    return (
      <div className="mx-auto max-w-md p-4">
        <Card>
          <ErrorState
            onRetry={() => {
              void tasks.refetch();
              void projects.refetch();
            }}
          />
        </Card>
      </div>
    );
  if (tasks.isLoading || projects.isLoading)
    return (
      <div className="mx-auto max-w-md space-y-3 p-4">
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-60 rounded-xl" />
      </div>
    );

  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <SmartphoneIcon className="size-5 text-accent" />
          {t('tech.field.title')}
        </h1>
        <p className="text-[13px] text-fg-muted">{f.l(user.name)}</p>
      </div>
      <OfflineBar />
      <SiteIssuesCard />
      <RegisterDeviceButton />

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={MapPinIcon} title={t('tech.field.noProject')} />
        </Card>
      ) : (
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium">{t('tech.field.site')}</span>
            {visit ? (
              <Badge tone="success" dot>
                {t('tech.field.onSite', {
                  time: new Intl.DateTimeFormat(f.locale, { hour: '2-digit', minute: '2-digit' }).format(
                    new Date(visit.checkIn)
                  )
                })}
              </Badge>
            ) : (
              <Badge>{t('tech.field.offSite')}</Badge>
            )}
          </div>
          <Select
            aria-label={t('projects.pick')}
            disabled={Boolean(visit)}
            value={p?.id ?? ''}
            onChange={(e) => setPicked(e.target.value)}
          >
            {list.map((x) => (
              <option key={x.id} value={x.id}>
                {x.code} · {f.l(x.title)}
              </option>
            ))}
          </Select>
          {visit ? (
            <Button
              className="h-12 w-full"
              variant="secondary"
              icon={<LogOutIcon />}
              disabledReason={canEdit ? offlineReason : t('common.noPermission')}
              loading={finish.isPending}
              onClick={() =>
                finish.mutate(undefined, {
                  onSuccess: () => toast.success(t('tech.field.checkedOut')),
                  onError: failed
                })
              }
            >
              {t('tech.field.checkOut')}
            </Button>
          ) : (
            <Button
              className="h-12 w-full"
              variant="primary"
              icon={<LogInIcon />}
              disabledReason={siteReason ?? offlineReason}
              loading={start.isPending}
              onClick={() =>
                p && start.mutate(p.id, { onSuccess: () => toast.success(t('tech.field.checkedIn')), onError: failed })
              }
            >
              {t('tech.field.checkIn')}
            </Button>
          )}
          {teamBlocked && (
            <p className="text-xs text-fg-subtle" role="status">
              {t(teamBlocked)}
            </p>
          )}
        </Card>
      )}

      {recentVisits.length > 0 && (
        <Card>
          <CardHeader title={t('tech.field.recent')} />
          <ul className="divide-y divide-line px-4 pb-3">
            {recentVisits.map((v) => (
              <li key={`${v.projectId}-${v.checkIn}`} className="flex items-center gap-2 py-2 text-[13px]">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {codeOf(v.projectId)} · {f.date(v.checkIn)}
                  </span>
                  <span className="block text-xs text-fg-subtle">
                    {hhmm(v.checkIn)} – {v.checkOut ? hhmm(v.checkOut) : t('tech.field.openVisit')}
                    {v.corrections?.length ? ` · ${t('tech.field.corrected')}` : ''}
                  </span>
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  disabledReason={canEdit ? offlineReason : t('common.noPermission')}
                  onClick={() => setCorrecting(v)}
                >
                  {t('tech.field.correct.action')}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <FormDialog
        key={correcting ? `correct-${correcting.checkIn}` : 'closed'}
        schema={visitCorrectionSchema}
        serverError={correct.error}
        open={correcting !== null}
        onClose={() => setCorrecting(null)}
        title={t('tech.field.correct.title')}
        description={correcting ? codeOf(correcting.projectId) : undefined}
        submitLabel={t('common.save')}
        busy={correct.isPending}
        initial={
          correcting
            ? {
                date: dayOf(correcting.checkIn),
                checkIn: timeOf(correcting.checkIn),
                checkOut: timeOf(correcting.checkOut)
              }
            : undefined
        }
        fields={[
          { name: 'date', label: t('tech.field.correct.date'), type: 'date', required: true, full: true },
          { name: 'checkIn', label: t('tech.field.correct.checkIn'), required: true, placeholder: '07:30' },
          {
            name: 'checkOut',
            label: t('tech.field.correct.checkOut'),
            required: true,
            placeholder: '16:00',
            hint: t('tech.field.correct.checkOutHint')
          },
          { name: 'reason', label: t('tech.field.correct.reason'), type: 'textarea', required: true }
        ]}
        onSubmit={(v) => {
          if (!correcting) return;
          const start = new Date(`${v.date}T${v.checkIn}`);
          const end = new Date(`${v.date}T${v.checkOut}`);
          if (end <= start) end.setDate(end.getDate() + 1);
          correct.mutate(
            {
              employeeId: correcting.employeeId,
              visitCheckIn: correcting.checkIn,
              checkIn: start.toISOString(),
              checkOut: end.toISOString(),
              reason: v.reason
            },
            {
              onSuccess: () => {
                toast.success(t('tech.field.correct.done'));
                setCorrecting(null);
              },
              onError: failed
            }
          );
        }}
      />

      <TaskDetails id={openTask} onClose={() => setOpenTask(null)} />
      {mapsOn && <RouteCard projects={routeProjects} tickets={routeTickets} start={routeStart} />}
      <Card>
        <CardHeader title={t('tech.field.today')} subtitle={t('tech.field.taskCount', { n: f.number(today.length) })} />
        <ul className="space-y-2 px-4 pb-4">
          {today.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
              <button type="button" className="min-w-0 text-start" onClick={() => setOpenTask(x.id)}>
                <span className="block truncate text-[13px] font-medium">{f.l(x.title)}</span>
                <span className="block text-[11px] text-fg-subtle">
                  {x.code} · {codeOf(x.projectId)} · {f.l(systemById[x.system].label)}
                </span>
              </button>
              <Button
                size="icon"
                aria-label={t('tech.field.markDone')}
                disabledReason={canEdit ? undefined : t('common.noPermission')}
                onClick={() => done.mutate(x.id, { onSuccess: ok, onError: failed })}
              >
                <CheckCircle2Icon />
              </Button>
            </li>
          ))}
          {today.length === 0 && (
            <li className="py-3 text-center text-[13px] text-fg-subtle">{t('tech.field.noTasks')}</li>
          )}
        </ul>
      </Card>

      {p && !teamBlocked && (
        <>
          <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-surface text-sm font-medium hover:bg-surface-2">
            <CameraIcon className="size-5" />
            {t('tech.field.photos')}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="sr-only"
              onChange={(e) =>
                void readPhotos(e.target.files).then(
                  (photos) =>
                    photos.length &&
                    report.mutate(
                      { projectId: p.id, photos },
                      {
                        onSuccess: () => toast.success(t('tech.field.uploaded', { n: f.number(photos.length) })),
                        onError: failed
                      }
                    )
                )
              }
            />
          </label>

          <Card>
            <CardHeader
              title={t('tech.field.install')}
              subtitle={pendingReports ? t('projects.progress.pendingCount', { n: pendingReports }) : undefined}
              action={
                <Button
                  size="xs"
                  variant="ghost"
                  disabledReason={
                    !canEdit ? t('common.noPermission') : !p.boqItems.length ? t('opsForms.field.noBoq') : undefined
                  }
                  onClick={() => setRecording(true)}
                >
                  {t('projects.progress.recordQty')}
                </Button>
              }
            />
            <ul className="space-y-2 px-4 pb-4 text-[13px]">
              {p.systems.map((s) => {
                const v = systemProgress(p, s);
                const area = p.areas.find((a) => a.system === s && a.percent < 100);
                return (
                  <li key={s} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{f.l(systemById[s].label)}</span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums text-fg-subtle">{f.percent(v)}</span>
                      <Button
                        size="xs"
                        disabledReason={
                          !canEdit ? t('common.noPermission') : !area ? t('opsForms.field.systemDone') : undefined
                        }
                        onClick={() =>
                          area &&
                          progress.mutate(
                            { projectId: p.id, areaId: area.id, percent: Math.min(100, area.percent + 10) },
                            { onSuccess: submitted, onError: (e) => toast.error(errorText(t, e)) }
                          )
                        }
                      >
                        +{f.percent(10)}
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>

          <SiteReceiptDialog order={confirming} onClose={() => setConfirming(null)} onDone={ok} />
          {siteOrders.length > 0 && (
            <Card>
              <CardHeader title={t('proc.directToSite')} icon={<PackageCheckIcon className="size-4 text-accent" />} />
              <ul className="space-y-2 px-4 pb-4">
                {siteOrders.map((order) => (
                  <li
                    key={order.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-line p-3 text-[13px]"
                  >
                    <span className="font-mono">{order.code}</span>
                    <Button
                      size="xs"
                      disabledReason={
                        !canEdit ? t('common.noPermission') : online ? undefined : t('offline.receiptOnline')
                      }
                      onClick={() => setConfirming(order)}
                    >
                      {t('proc.confirmSiteReceipt')}
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader
              title={t('tech.field.checklist')}
              icon={<ClipboardCheckIcon className="size-4 text-accent" />}
            />
            <div className="px-4 pb-4">
              {openCheck && nextItem ? (
                <>
                  <p className="text-xs text-fg-subtle">{f.l(systemById[openCheck.system].label)}</p>
                  <p className="mb-3 text-[13px] font-medium">{f.l(nextItem.label)}</p>
                  <Button
                    className="h-11 w-full"
                    variant="primary"
                    disabledReason={canEdit ? undefined : t('common.noPermission')}
                    onClick={() =>
                      check.mutate(
                        { id: openCheck.id, itemId: nextItem.id, label: f.l(nextItem.label) },
                        { onSuccess: ok, onError: failed }
                      )
                    }
                  >
                    {t('tech.field.passItem')}
                  </Button>
                </>
              ) : (
                <p className="text-center text-[13px] text-fg-subtle">{t('tech.field.checklistDone')}</p>
              )}
            </div>
          </Card>
          <FormDialog
            schema={executedQtySchema}
            serverError={progress.error}
            open={recording}
            onClose={() => setRecording(false)}
            title={t('projects.progress.recordQty')}
            submitLabel={t('common.save')}
            busy={progress.isPending}
            fields={[
              {
                name: 'boqItemId',
                label: t('projects.progress.boqItem'),
                type: 'select',
                required: true,
                full: true,
                options: p.boqItems.map((b) => ({ value: b.id, label: `${f.l(b.name)} (${f.number(b.qty)})` }))
              },
              { name: 'qty', label: t('projects.progress.qty'), type: 'quantity', required: true },
              { name: 'percent', label: t('common.progress'), type: 'percent', required: true }
            ]}
            onSubmit={(v) => {
              const item = p.boqItems.find((b) => b.id === v.boqItemId);
              const area = p.areas.find((a) => a.system === item?.system) ?? p.areas[0];
              if (!area) return;
              progress.mutate(
                { projectId: p.id, areaId: area.id, percent: v.percent, boqItemId: v.boqItemId, executedQty: v.qty },
                {
                  onSuccess: () => {
                    setRecording(false);
                    submitted();
                  },
                  onError: failed
                }
              );
            }}
          />
        </>
      )}
    </div>
  );
}
