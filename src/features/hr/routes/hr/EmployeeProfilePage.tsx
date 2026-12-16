import { useState, type ReactNode } from 'react';
import { useParams, useSearch, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { isFeatureOn } from '../../../../config/features';
import { ArrowLeftIcon, FileCheckIcon, PencilLineIcon, PlusIcon } from 'lucide-react';
import type { EmployeeDocument } from '../../../../types/backoffice';
import { departmentById } from '../../../../config/departments';
import { usePermission } from '../../../../hooks/usePermission';
import { useFormat } from '../../../../lib/format';
import { Avatar } from '../../../../components/ui/Avatar';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { Tabs } from '../../../../components/ui/Tabs';
import {
  useProfiles,
  useEmployeeDocs,
  useAssets,
  useTraining,
  useEvaluations,
  useAttendance,
  useLeave
} from '../../../backoffice/api';
import { useEmployeeById } from '../../../../hooks/useLookups';
import { useLeaveTypes } from '../../timeUi';
import { EmployeeEditDialog, DocumentDialog, TrainingDialog } from '../../components/HrForms';
import { useHrWrite } from './shared';
import { DocumentList } from './DocumentList';
import { HrLettersPanel } from './HrLettersPanel';
import { DEFAULT_NOTICE_DAYS } from '../../contractTerms';
import { localToday } from '../../../service/amcTerms';

const profileTabs = [
  'personal',
  'job',
  'documents',
  'assets',
  'training',
  'evaluations',
  'attendance',
  'leaves',
  'timeline'
] as const;
type ProfileTab = (typeof profileTabs)[number];

export function EmployeeProfilePage() {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const { withBalance, nameOf: typeName } = useLeaveTypes();
  const f = useFormat();
  const { canSeeCost, can, role } = usePermission();
  const hrWrite = useHrWrite();
  const isHr = role === 'hrManager';
  const [editing, setEditing] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [renewing, setRenewing] = useState<EmployeeDocument | null>(null);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const { employeeId } = useParams({ strict: false }) as { employeeId?: string };
  const { data, isLoading, isError, refetch } = useProfiles();
  const docs = useEmployeeDocs();
  const assets = useAssets();
  const training = useTraining();
  const evals = useEvaluations();
  const attendance = useAttendance();
  const leave = useLeave();
  // A document-expiry notification opens this page on the documents tab (?tab=documents); contracts open ?tab=job.
  const search = useSearch({ strict: false }) as { tab?: string };
  const [tab, setTab] = useState<ProfileTab>(profileTabs.find((id) => id === search.tab) ?? 'personal');
  const e = employeeId ? employeeById(employeeId) : undefined;
  const p = data?.find((x) => x.employeeId === employeeId);
  const wrap = 'mx-auto max-w-[1200px] space-y-5 p-4 sm:p-6 lg:p-8';
  const back = (
    <Link to="/hr/employees" className="inline-flex items-center gap-1.5 text-[13px] text-fg-subtle hover:text-fg">
      <ArrowLeftIcon className="size-3.5 rtl:rotate-180" />
      {t('hr.emp.back')}
    </Link>
  );

  if (isError || (!e && !isLoading))
    return (
      <div className={wrap}>
        {back}
        <Card>
          <ErrorState onRetry={() => void refetch()} message={t('hr.emp.notFound')} />
        </Card>
      </div>
    );
  if (isLoading || !p || !e)
    return (
      <div className={wrap}>
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );

  const fact = (label: string, value: ReactNode) => (
    <div key={label}>
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
  const list = (items: { key: string; left: string; right: string }[]) =>
    items.length === 0 ? (
      <EmptyState icon={FileCheckIcon} title={t('hr.emp.nothing')} className="py-8" />
    ) : (
      <ul className="divide-y divide-line px-5 py-2 text-[13px]">
        {items.map((i) => (
          <li key={i.key} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 truncate">{i.left}</span>
            <span className="shrink-0 text-xs text-fg-subtle">{i.right}</span>
          </li>
        ))}
      </ul>
    );

  const days = (attendance.data ?? []).filter((a) => a.employeeId === e.id);
  // Still on probation on today's business day (the end day included).
  const onProbation = !!p.probationEnd && p.probationEnd >= localToday();

  return (
    <div className={wrap}>
      {back}
      <Card className="flex flex-wrap items-center gap-4 p-5">
        <Avatar name={f.l(e.name)} seed={e.id} size="xl" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{f.l(e.name)}</h1>
          <p className="text-[13px] text-fg-muted">
            <span className="font-mono text-xs">{e.code}</span> · {f.l(e.title)} · {f.l(departmentById[e.dept].label)}
          </p>
          <p className="text-xs text-fg-subtle">
            {p.managerId ? t('hr.emp.reportsTo', { name: f.l(employeeById(p.managerId)?.name) }) : t('hr.emp.top')}
          </p>
          {onProbation && (
            <p className="mt-1 text-xs font-medium text-warning">
              {t('hr.terms.onProbationUntil', { date: f.date(p.probationEnd as string) })}
            </p>
          )}
        </div>
        <Button
          size="sm"
          icon={<PencilLineIcon />}
          disabledReason={hrWrite('updateEmployee') ? undefined : t('hr.onlyHrManager')}
          onClick={() => setEditing(true)}
        >
          {t('hr.edit.action')}
        </Button>
      </Card>
      <Tabs<ProfileTab>
        value={tab}
        onChange={setTab}
        tabs={profileTabs
          .filter((id) => id !== 'evaluations' || isFeatureOn('performanceEvaluation'))
          .map((id) => ({ id, label: t(`hr.tab.${id}`) }))}
      />
      {tab === 'documents' && isHr && (
        <div className="flex justify-end">
          <Button size="sm" icon={<PlusIcon />} onClick={() => setDocOpen(true)}>
            {t('hr.docs.add')}
          </Button>
        </div>
      )}
      {tab === 'training' && (
        <div className="flex justify-end">
          <Button
            size="sm"
            icon={<PlusIcon />}
            disabledReason={hrWrite('addTraining') ? undefined : t('hr.onlyHrManager')}
            onClick={() => setTrainingOpen(true)}
          >
            {t('hr.trn.add')}
          </Button>
        </div>
      )}
      <Card>
        {tab === 'personal' && (
          <dl className="grid gap-4 p-5 text-[13px] sm:grid-cols-3">
            {fact(t('hr.f.nationality'), f.l(p.nationality))}
            {fact(t('hr.f.nationalId'), p.nationalId || '—')}
            {fact(t('hr.f.birth'), p.birthDate ? f.date(p.birthDate) : '—')}
            {fact(t('lead.email'), e.email)}
            {fact(t('partners.col.phone'), <span dir="ltr">{e.phone}</span>)}
          </dl>
        )}
        {tab === 'job' && (
          <dl className="grid gap-4 p-5 text-[13px] sm:grid-cols-3">
            {fact(t('hr.col.title'), f.l(e.title))}
            {fact(t('hr.col.dept'), f.l(departmentById[e.dept].label))}
            {fact(t('hr.col.hired'), f.date(p.hireDate))}
            {fact(t('hr.f.contract'), t(`hr.contract.${p.contractType}`))}
            {p.contractType === 'fixedTerm' && fact(t('hr.f.contractEnd'), f.date(p.contractEnd))}
            {(canSeeCost || can('hr', 'view')) && fact(t('hr.f.salary'), f.money(p.basic + p.allowances))}
            {fact(
              t('hr.terms.probation'),
              p.probationMonths == null
                ? '—'
                : p.probationEnd
                  ? t(onProbation ? 'hr.terms.onProbationUntil' : 'hr.terms.probationEnded', {
                      date: f.date(p.probationEnd)
                    })
                  : t('hr.terms.noProbation')
            )}
            {fact(t('hr.terms.notice'), t('hr.terms.nDays', { n: f.number(p.noticeDays ?? DEFAULT_NOTICE_DAYS) }))}
            {fact(
              t('hr.terms.annualLeave'),
              p.annualLeaveDays == null
                ? t('hr.terms.companyRule')
                : t('hr.terms.nDays', { n: f.number(p.annualLeaveDays) })
            )}
            {fact(
              t('hr.terms.weeklyRest'),
              (p.weeklyRestDays ?? []).map((d) => t(`hr.terms.day.${d}`)).join(' · ') || '—'
            )}
            {p.nonCompeteMonths != null &&
              fact(t('hr.terms.nonCompete'), t('hr.terms.nMonths', { n: f.number(p.nonCompeteMonths) }))}
            {p.mohreTransactionNo &&
              fact(t('hr.terms.mohre'), <span className="font-mono">{p.mohreTransactionNo}</span>)}
            {p.salesTarget &&
              fact(
                t('hr.terms.salesTarget'),
                `${f.money(p.salesTarget.amount)} · ${t(`hr.terms.period.${p.salesTarget.period}`)}`
              )}
          </dl>
        )}
        {tab === 'documents' &&
          (isHr ? (
            <>
              <DocumentList
                docs={(docs.data ?? []).filter((d) => d.employeeId === e.id)}
                onRenew={setRenewing}
                empty={t('hr.emp.nothing')}
              />
              <HrLettersPanel employeeId={e.id} leave={leave.data ?? []} />
            </>
          ) : (
            <EmptyState icon={FileCheckIcon} title={t('hr.docs.hrOnly')} className="py-8" />
          ))}
        {tab === 'assets' &&
          list(
            (assets.data ?? [])
              .filter((a) => a.employeeId === e.id)
              .map((a) => ({ key: a.id, left: `${a.code} · ${a.name}`, right: t(`hr.asset.${a.kind}`) }))
          )}
        {tab === 'training' &&
          list(
            (training.data ?? [])
              .filter((x) => x.employeeId === e.id)
              .map((x) => ({ key: x.id, left: f.l(x.course), right: f.date(x.date) }))
          )}
        {tab === 'evaluations' &&
          list(
            (evals.data ?? [])
              .filter((x) => x.employeeId === e.id)
              .flatMap((x) =>
                x.kpis.map((kpi) => ({
                  key: `${x.id}-${kpi.name.en}`,
                  left: f.l(kpi.name),
                  right: f.number(kpi.score)
                }))
              )
          )}
        {tab === 'attendance' && (
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
            {(['present', 'late', 'absent', 'leave'] as const).map((s) => (
              <div key={s} className="rounded-lg border border-line p-3">
                <p className="text-xs text-fg-subtle">{t(`status.${s}`)}</p>
                <p className="text-lg font-semibold tabular-nums">
                  {f.number(days.filter((d) => d.status === s).length)}
                </p>
              </div>
            ))}
          </div>
        )}
        {tab === 'timeline' &&
          list(
            [
              { key: 'hired', date: p.hireDate, left: t('hr.emp.tlHired') },
              ...(training.data ?? [])
                .filter((x) => x.employeeId === e.id && x.status === 'completed')
                .map((x) => ({ key: x.id, date: x.date, left: t('hr.emp.tlTraining', { course: f.l(x.course) }) })),
              ...(leave.data ?? [])
                .filter((l) => l.employeeId === e.id && l.status === 'approved')
                .map((l) => ({ key: l.id, date: l.from, left: t('hr.emp.tlLeave', { n: f.number(l.days) }) })),
              ...(assets.data ?? [])
                .filter((a) => a.employeeId === e.id && a.assignedAt)
                .map((a) => ({ key: a.id, date: a.assignedAt as string, left: t('hr.emp.tlAsset', { name: a.name }) }))
            ]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((x) => ({ key: x.key, left: x.left, right: f.date(x.date) }))
          )}
        {tab === 'leaves' && (
          <>
            <div className="grid grid-cols-3 gap-3 p-5">
              {withBalance.map(({ value: s, label }) => (
                <div key={s} className="rounded-lg border border-line p-3">
                  <p className="text-xs text-fg-subtle">{label}</p>
                  <p className="text-lg font-semibold tabular-nums">{f.number(p.balances[s] ?? 0)}</p>
                </div>
              ))}
            </div>
            {list(
              (leave.data ?? [])
                .filter((l) => l.employeeId === e.id)
                .map((l) => ({
                  key: l.id,
                  left: `${l.code} · ${typeName(l.type)}`,
                  right: t(`status.${l.status}`)
                }))
            )}
          </>
        )}
      </Card>
      <EmployeeEditDialog employee={editing ? e : null} profile={p} onClose={() => setEditing(false)} />
      <DocumentDialog
        open={docOpen || renewing !== null}
        document={renewing}
        employeeId={e.id}
        onClose={() => {
          setDocOpen(false);
          setRenewing(null);
        }}
      />
      <TrainingDialog open={trainingOpen} employeeId={e.id} onClose={() => setTrainingOpen(false)} />
    </div>
  );
}
