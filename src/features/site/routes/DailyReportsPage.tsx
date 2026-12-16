import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, ClipboardListIcon, PencilIcon, PlusIcon, SendIcon, Undo2Icon } from 'lucide-react';
import type { DailyReport, ReportEquipmentLine } from '../../../types/site';
import { dailyReportStatuses } from '../../../types/site';
import { systemById } from '../../../config/systems';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import { siteToday, useDailyReports, useEquipment, useSiteProjects } from '../api';
import { DailyReportForm, type DailyReportSave } from '../components/DailyReportForm';
import { SiteStatusBadge } from '../components/SiteStatusBadge';
import { useSiteColumns } from '../components/useSiteColumns';
import { isEditable, manDaysByProject, manpowerTotals, MAX_PHOTOS } from '../dailyReportRules';
import { siteRepository } from '../repository';
import { reasonSchema } from '../schemas';
import { monthOf } from '../siteDates';

type Tab = 'reports' | 'manDays';
type Form = { kind: 'new' } | { kind: 'edit'; row: DailyReport };
const rowId = (r: { id: string }) => r.id;

/**
 * Site Operations › Daily Site Reports: one report per project and day, written on site (draft → submitted) and
 * approved or returned by the project or technical manager; the man-days of the month come from them.
 */
export function DailyReportsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const may = (operation: string) => mayCall(role, 'site', operation, false);
  const [tab, setTab] = useState<Tab>('reports');
  const reports = useDailyReports();
  const projects = useSiteProjects();
  const register = useEquipment();
  const employeeById = useEmployeeById();
  const [form, setForm] = useState<Form | null>(null);
  const [returning, setReturning] = useState<DailyReport | null>(null);
  const kit = useSiteColumns<DailyReport>();
  const create = useCommand(siteRepository.createDailyReport);
  const update = useCommand(siteRepository.updateDailyReport);
  const submit = useCommand(siteRepository.submitDailyReport);
  const review = useCommand(siteRepository.reviewDailyReport);
  const { record: viewing, open, close } = useOpenRecord(reports.data, rowId);
  const month = monthOf(siteToday());
  const list = useMemo(() => reports.data ?? [], [reports.data]);
  const manDays = useMemo(() => manDaysByProject(list, month), [list, month]);
  // Midday, so no time zone moves the first of the month into the month before.
  const monthName = f.dateWith(`${month}-01T12:00:00Z`, { month: 'long', year: 'numeric' });
  const when = (iso: string) => `${f.date(iso)} · ${f.time(iso)}`;

  const nameOf = (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : '—');
  const projectLabel = (id: string) => {
    const p = projects.byId(id);
    return p ? `${p.code} · ${f.l(p.title)}` : id;
  };
  const plantLabel = (line: ReportEquipmentLine) => {
    const e = line.equipmentId ? register.data?.find((x) => x.id === line.equipmentId) : undefined;
    return e ? `${e.code} · ${f.l(e.name)}` : (line.name ?? line.equipmentId ?? '—');
  };
  const tradeLabel = (trade: string) => f.l(systemById[trade as keyof typeof systemById]?.label) || trade;
  const mine = (r: DailyReport) => r.authorId === user.id;
  const canWrite = (r: DailyReport) => mine(r) && isEditable(r.status) && may('updateDailyReport');
  const canReview = (r: DailyReport) => r.status === 'submitted' && !mine(r) && may('reviewDailyReport');
  const busyWith = (pending: { id: string }[], r: DailyReport) => pending.some((v) => v.id === r.id);
  const done = (message: string, after?: () => void) => ({
    onSuccess: () => {
      toast.success(t(message));
      after?.();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });

  const openForm = (next: Form) => {
    create.reset();
    update.reset();
    setForm(next);
  };
  const save = ({ projectId, date, content, submit: send }: DailyReportSave) => {
    const saved = {
      onSuccess: () => {
        toast.success(t(send ? 'siteOps.daily.toast.submitted' : 'siteOps.daily.toast.saved'));
        setForm(null);
      }
    };
    if (form?.kind === 'edit') update.mutate({ id: form.row.id, ...content, submit: send }, saved);
    else create.mutate({ projectId, date, ...content, submit: send }, saved);
  };
  const approve = (r: DailyReport) =>
    review.mutate({ id: r.id, approve: true }, done('siteOps.daily.toast.approved', close));

  const rowActions = (r: DailyReport) => (
    <>
      {canWrite(r) && (
        <>
          <Button size="xs" variant="ghost" icon={<PencilIcon />} onClick={() => openForm({ kind: 'edit', row: r })}>
            {t('siteOps.daily.edit')}
          </Button>
          <Button
            size="xs"
            icon={<SendIcon />}
            loading={busyWith(submit.pendingInputs, r)}
            onClick={() => submit.mutate({ id: r.id }, done('siteOps.daily.toast.submitted'))}
          >
            {t('siteOps.daily.submit')}
          </Button>
        </>
      )}
      {canReview(r) && (
        <>
          <Button
            size="xs"
            variant="primary"
            icon={<CheckIcon />}
            loading={busyWith(review.pendingInputs, r)}
            onClick={() => approve(r)}
          >
            {t('siteOps.daily.approve')}
          </Button>
          <Button size="xs" icon={<Undo2Icon />} onClick={() => setReturning(r)}>
            {t('siteOps.daily.return')}
          </Button>
        </>
      )}
    </>
  );

  const columns = useMemo<ColumnDef<DailyReport>[]>(
    () => [
      kit.code(t('siteOps.daily.col.code'), (r) => r.code),
      kit.date('date', t('siteOps.common.date'), (r) => r.date),
      kit.label(
        'project',
        t('siteOps.common.project'),
        (r) => r.projectId,
        (r) => projects.codeOf(r.projectId)
      ),
      kit.label(
        'weather',
        t('siteOps.daily.col.weather'),
        (r) => r.weather,
        (r) =>
          t('siteOps.daily.weatherAt', {
            weather: t(`siteOps.daily.weather.${r.weather}`),
            n: f.number(r.temperature)
          })
      ),
      kit.number('workers', t('siteOps.daily.col.workers'), (r) => manpowerTotals(r.manpower).total),
      kit.number('stoppage', t('siteOps.daily.col.stoppage'), (r) => r.stoppageHours),
      kit.employee('author', t('siteOps.daily.col.author'), (r) => r.authorId),
      kit.siteStatus('status', t('siteOps.common.status'), (r) => r.status),
      kit.actions(rowActions)
    ],
    // The actions follow the role, the user and the requests in flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, t, f, role, user.id, projects, submit.pendingInputs, review.pendingInputs]
  );

  const count = (status: DailyReport['status']) => list.filter((r) => r.status === status).length;
  const tiles = [
    { label: t('siteOps.daily.tiles.waiting'), value: f.number(count('submitted')) },
    { label: t('siteOps.daily.tiles.returned'), value: f.number(count('returned')) },
    { label: t('siteOps.daily.tiles.drafts'), value: f.number(count('draft')) },
    {
      label: t('siteOps.daily.tiles.manDays'),
      value: f.number(manDays.reduce((s, r) => s + r.manDays, 0)),
      sub: monthName
    }
  ];
  const projectsInList = [...new Set(list.map((r) => r.projectId))];
  const editing = form?.kind === 'edit' ? form.row : undefined;
  const workersOf = (r: DailyReport) => manpowerTotals(r.manpower);

  return (
    <div className={page}>
      <PageHeader
        title={t('siteOps.daily.title')}
        description={t('siteOps.daily.subtitle')}
        actions={
          may('createDailyReport') && (
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => openForm({ kind: 'new' })}>
              {t('siteOps.daily.new')}
            </Button>
          )
        }
      />
      <StatTiles tiles={tiles} isLoading={reports.isLoading} />
      <Tabs
        tabs={[
          { id: 'reports' as const, label: t('siteOps.daily.tabs.reports'), count: reports.data?.length },
          { id: 'manDays' as const, label: t('siteOps.daily.tabs.manDays') }
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'reports' ? (
        <DataTable<DailyReport>
          data={list}
          columns={columns}
          getRowId={rowId}
          isLoading={reports.isLoading}
          isError={reports.isError}
          onRetry={() => void reports.refetch()}
          onRowClick={open}
          exportName="daily-site-reports"
          exportTitle={t('siteOps.daily.title')}
          searchPlaceholder={t('siteOps.daily.search')}
          initialSorting={[{ id: 'date', desc: true }]}
          filters={[
            {
              columnId: 'status',
              label: t('siteOps.common.status'),
              options: dailyReportStatuses.map((s) => ({ value: s, label: t(`siteOps.status.${s}`) }))
            },
            {
              columnId: 'project',
              label: t('siteOps.common.project'),
              options: projectsInList.map((id) => ({ value: id, label: projects.codeOf(id) }))
            }
          ]}
          emptyState={
            <EmptyState
              icon={ClipboardListIcon}
              title={t('siteOps.daily.empty')}
              description={t('siteOps.daily.emptyBody')}
            />
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <p className="border-b border-line px-3 py-2 text-xs text-fg-subtle">
            {t('siteOps.daily.manDaysHint', { month: monthName })}
          </p>
          <table className="w-full text-[13px]">
            <thead className="text-xs text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start">{t('siteOps.common.project')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.daily.col.reports')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.daily.fields.own')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.daily.fields.subcontractor')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.daily.col.manDays')}</th>
              </tr>
            </thead>
            <tbody>
              {manDays.map((r) => (
                <tr key={r.projectId} className="border-t border-line">
                  <td className="px-3 py-2 font-medium">{projectLabel(r.projectId)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.reports)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.own)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.subcontractor)}</td>
                  <td className="px-3 py-2 text-end font-medium tabular-nums">{f.number(r.manDays)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <td className="px-3 py-2">{t('siteOps.common.total')}</td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {f.number(manDays.reduce((s, r) => s + r.reports, 0))}
                </td>
                <td className="px-3 py-2 text-end tabular-nums">{f.number(manDays.reduce((s, r) => s + r.own, 0))}</td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {f.number(manDays.reduce((s, r) => s + r.subcontractor, 0))}
                </td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {f.number(manDays.reduce((s, r) => s + r.manDays, 0))}
                </td>
              </tr>
            </tfoot>
          </table>
          {!reports.isLoading && manDays.length === 0 && (
            <EmptyState icon={ClipboardListIcon} title={t('siteOps.daily.noManDays')} />
          )}
        </div>
      )}

      <RecordDetails
        open={viewing !== null}
        onClose={close}
        size="xl"
        title={viewing ? `${viewing.code} · ${projects.codeOf(viewing.projectId)} · ${f.date(viewing.date)}` : ''}
        subtitle={viewing && <SiteStatusBadge status={viewing.status} />}
        actions={viewing && (canWrite(viewing) || canReview(viewing)) ? rowActions(viewing) : undefined}
        fields={
          viewing
            ? [
                { label: t('siteOps.common.project'), value: projectLabel(viewing.projectId), full: true },
                {
                  label: t('siteOps.daily.fields.weather'),
                  value: t('siteOps.daily.weatherAt', {
                    weather: t(`siteOps.daily.weather.${viewing.weather}`),
                    n: f.number(viewing.temperature)
                  })
                },
                {
                  label: t('siteOps.daily.fields.workingHours'),
                  value: f.number(viewing.workingHours)
                },
                {
                  label: t('siteOps.daily.fields.stoppageHours'),
                  value: viewing.stoppageHours
                    ? `${f.number(viewing.stoppageHours)} · ${viewing.stoppageReason ?? ''}`
                    : f.number(0)
                },
                {
                  label: t('siteOps.daily.col.workers'),
                  value: t('siteOps.daily.workersTotal', {
                    n: f.number(workersOf(viewing).total),
                    own: f.number(workersOf(viewing).own),
                    sub: f.number(workersOf(viewing).subcontractor)
                  })
                },
                { label: t('siteOps.daily.col.author'), value: nameOf(viewing.authorId) },
                {
                  label: t('siteOps.daily.col.reviewedBy'),
                  value: viewing.reviewedBy
                    ? `${nameOf(viewing.reviewedBy)} · ${when(viewing.reviewedAt ?? '')}`
                    : undefined
                },
                ...(viewing.status === 'returned' && viewing.returnReason
                  ? [{ label: t('siteOps.daily.returnReason'), value: viewing.returnReason, full: true }]
                  : []),
                ...(viewing.status === 'submitted' && mine(viewing) && may('reviewDailyReport')
                  ? [{ label: t('siteOps.daily.review'), value: t('siteOps.daily.ownReport'), full: true }]
                  : [])
              ]
            : []
        }
      >
        {viewing && (
          <>
            <section>
              <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('siteOps.daily.fields.manpower')}</h3>
              <table className="w-full rounded-lg border border-line text-[13px]">
                <thead className="text-xs text-fg-subtle">
                  <tr>
                    <th className="px-3 py-1.5 text-start">{t('siteOps.daily.fields.trade')}</th>
                    <th className="px-3 py-1.5 text-end">{t('siteOps.daily.fields.own')}</th>
                    <th className="px-3 py-1.5 text-end">{t('siteOps.daily.fields.subcontractor')}</th>
                    <th className="px-3 py-1.5 text-start">{t('siteOps.daily.fields.subcontractorName')}</th>
                  </tr>
                </thead>
                <tbody>
                  {viewing.manpower.map((l, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-3 py-1.5">{tradeLabel(l.trade)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.number(l.own)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{f.number(l.subcontractor)}</td>
                      <td className="px-3 py-1.5 text-fg-muted">{l.subcontractorName ?? '—'}</td>
                    </tr>
                  ))}
                  {viewing.manpower.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3 py-1.5 text-xs text-fg-subtle">
                        {t('siteOps.daily.none')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
            <section>
              <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('siteOps.daily.fields.plant')}</h3>
              <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                {viewing.equipment.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3 px-3 py-1.5">
                    <span>{plantLabel(l)}</span>
                    <span className="tabular-nums text-fg-muted">
                      {t('siteOps.daily.hoursValue', { n: f.number(l.hours) })}
                    </span>
                  </li>
                ))}
                {viewing.equipment.length === 0 && (
                  <li className="px-3 py-1.5 text-xs text-fg-subtle">{t('siteOps.daily.none')}</li>
                )}
              </ul>
            </section>
            <section>
              <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('siteOps.daily.fields.activities')}</h3>
              <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                {viewing.activities.map((a, i) => (
                  <li key={i} className="px-3 py-1.5">
                    <p className="font-medium">{a.description}</p>
                    <p className="text-xs text-fg-subtle">
                      {tradeLabel(a.trade)} · {a.location}
                    </p>
                  </li>
                ))}
                {viewing.activities.length === 0 && (
                  <li className="px-3 py-1.5 text-xs text-fg-subtle">{t('siteOps.daily.none')}</li>
                )}
              </ul>
            </section>
            <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
              {(
                [
                  ['siteOps.daily.fields.materialsReceived', viewing.materialsReceived],
                  ['siteOps.daily.fields.visitors', viewing.visitors],
                  ['siteOps.daily.fields.issues', viewing.issues],
                  ['siteOps.daily.fields.hseNotes', viewing.hseNotes]
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-fg-subtle">{t(label)}</dt>
                  <dd className="mt-0.5 whitespace-pre-line break-words">{value ?? '—'}</dd>
                </div>
              ))}
            </dl>
            {viewing.photos.length > 0 && (
              <section>
                <h3 className="mb-2 text-xs font-medium text-fg-subtle">
                  {t('siteOps.daily.fields.photos', {
                    n: f.number(viewing.photos.length),
                    max: f.number(MAX_PHOTOS)
                  })}
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {viewing.photos.map((src, i) => (
                    <li key={i}>
                      <a href={src} target="_blank" rel="noreferrer">
                        <img
                          src={src}
                          alt={t('siteOps.daily.photoAlt', { n: i + 1 })}
                          className="size-24 rounded-lg border border-line object-cover"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('siteOps.daily.history')}</h3>
              <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                {viewing.history.map((h, i) => (
                  <li key={i} className="px-3 py-1.5">
                    <p className="font-medium">{t(`siteOps.daily.events.${h.status}`)}</p>
                    <p className="text-xs text-fg-subtle">
                      {nameOf(h.by)} · {when(h.at)}
                      {h.note ? ` · ${h.note}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </RecordDetails>

      {form && (
        <DailyReportForm
          key={editing ? `edit-${editing.id}` : 'new'}
          report={editing}
          busy={create.isPending || update.isPending}
          serverError={editing ? update.error : create.error}
          onClose={() => setForm(null)}
          onSave={save}
        />
      )}
      <FormDialog
        key={returning ? `return-${returning.id}` : 'return-closed'}
        open={returning !== null}
        onClose={() => setReturning(null)}
        title={t('siteOps.daily.returnTitle', { code: returning?.code ?? '' })}
        description={t('siteOps.daily.returnHint')}
        submitLabel={t('siteOps.daily.return')}
        busy={review.isPending}
        serverError={review.error}
        schema={reasonSchema}
        fields={[{ name: 'reason', label: t('siteOps.daily.returnReason'), type: 'textarea', required: true }]}
        onSubmit={(v) =>
          returning &&
          review.mutate(
            { id: returning.id, approve: false, reason: v.reason },
            done('siteOps.daily.toast.returned', () => setReturning(null))
          )
        }
      />
    </div>
  );
}
