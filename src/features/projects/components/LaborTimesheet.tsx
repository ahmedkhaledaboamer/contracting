import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, ClockIcon, PlusIcon, XIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { LaborCostEntry, Project } from '../../../types/operations';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeById, useProjectCode } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { mayCall } from '../../../lib/accessPolicy';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { useProjects, useTasks } from '../../operations/api';
import { projectsRepository } from '../repository';
import { qcRejectReasonSchema } from '../schemas';
import { teamBlocker } from '../team';
import { useLaborEntries, useLaborRates } from '../laborApi';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { MissingRecord } from './RecordBits';
import { useOpenRecord } from '../useOpenRecord';

/** Opens the log-hours form when Quick New asked for it (rendered on the Labour hours page only). */
function QuickLabourForm({ onOpen }: { onOpen: () => void }) {
  usePendingForm('labour', onOpen);
  return null;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Labour timesheet: the PM, Technical Manager or a site engineer logs hours (rate from the employee's cost rate);
 * the Project Manager approves them, which posts the cost to the project and the ledger, or rejects with a reason.
 */
export function LaborTimesheet({
  projectId,
  status,
  embedded = false
}: {
  /** One project; without it every project is listed and the form asks for the project. */
  projectId?: string;
  status?: LaborCostEntry['status'];
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const k = useColumnKit<LaborCostEntry>();
  const codeOf = useProjectCode();
  const { data, isLoading, isError, refetch } = useLaborEntries(projectId);
  const [adding, setAdding] = useState(false);
  const [rejecting, setRejecting] = useState<LaborCostEntry | null>(null);
  const review = useCommand(projectsRepository.reviewLabor);
  const canSubmit = mayCall(role, 'projects', 'submitLabor', false);
  const canApprove = mayCall(role, 'projects', 'reviewLabor', false);
  const rows = useMemo(() => (data ?? []).filter((r) => !status || (r.status ?? 'posted') === status), [data, status]);
  const employeeById = useEmployeeById();
  const tasks = useTasks();
  // `?open=<entry id or code>` opens an entry, filtered out or not (from a labour approval notification).
  const entry = useOpenRecord(data);
  const viewed = entry.record;
  const viewedTask = viewed?.sourceCode ? tasks.data?.find((x) => x.code === viewed.sourceCode) : undefined;

  const decide = (r: LaborCostEntry, approve: boolean, reason?: string) =>
    review.mutate(
      { id: r.projectId, laborId: r.id, approve, reason },
      {
        onSuccess: () => {
          toast.success(t(approve ? 'labour.approvedToast' : 'labour.rejectedToast', { code: r.code }));
          setRejecting(null);
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  const columns = useMemo<ColumnDef<LaborCostEntry>[]>(() => {
    const reasonFor = (r: LaborCostEntry) =>
      !canApprove ? t('labour.onlyPm') : r.submittedBy === user.id ? t('labour.err.ownEntry') : undefined;
    return [
      k.code(t('labour.col.code'), (r) => r.code),
      k.date('date', t('labour.col.date'), (r) => r.date),
      ...(projectId ? [] : [k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project')]),
      k.employee('employee', t('labour.col.employee'), (r) => r.employeeId),
      k.code(t('labour.col.task'), (r) => r.sourceCode ?? '', 'task'),
      k.number('hours', t('labour.col.hours'), (r) => r.hours),
      k.money('rate', t('labour.col.rate'), (r) => r.rate),
      k.money('amount', t('labour.col.amount'), (r) => r.amount),
      k.status('status', t('labour.col.status'), (r) => r.status ?? 'posted'),
      k.text('note', t('labour.col.note'), (r) =>
        r.status === 'rejected' && r.rejectReason
          ? t('labour.rejectedBecause', { reason: r.rejectReason })
          : f.l(r.note)
      ),
      k.actions((r) =>
        r.status === 'submitted' ? (
          <>
            <Button
              size="xs"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={reasonFor(r)}
              loading={review.pendingInputs.some((v) => v.laborId === r.id)}
              onClick={() => decide(r, true)}
            >
              {t('labour.approve')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<XIcon />}
              disabledReason={reasonFor(r)}
              onClick={() => setRejecting(r)}
            >
              {t('approvals.reject')}
            </Button>
          </>
        ) : null
      )
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, t, f, projectId, codeOf, canApprove, user.id, review.pendingInputs]);

  const pending = rows.filter((r) => r.status === 'submitted');
  const table = (
    <DataTable<LaborCostEntry>
      flush={embedded}
      data={rows}
      columns={columns}
      getRowId={(r) => r.id}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      pinned={['code']}
      exportName={projectId ? `${codeOf(projectId)}-labour` : 'labour-hours'}
      exportTitle={t('labour.title')}
      searchPlaceholder={embedded ? undefined : t('labour.search')}
      filters={
        embedded
          ? undefined
          : [
              {
                columnId: 'status',
                label: t('labour.col.status'),
                options: ['submitted', 'posted', 'rejected'].map((v) => ({ value: v, label: t(`status.${v}`) }))
              }
            ]
      }
      onRowClick={entry.open}
      emptyState={<EmptyState icon={ClockIcon} title={t('labour.emptyTitle')} description={t('labour.emptyBody')} />}
    />
  );
  const decisionReason = (r: LaborCostEntry) =>
    !canApprove ? t('labour.onlyPm') : r.submittedBy === user.id ? t('labour.err.ownEntry') : undefined;
  const addButton = (
    <Button
      variant="primary"
      size="sm"
      icon={<PlusIcon />}
      onClick={() => setAdding(true)}
      disabledReason={canSubmit ? undefined : t('labour.onlySite')}
    >
      {t('labour.log')}
    </Button>
  );

  return (
    <>
      {embedded ? (
        <Card className="overflow-hidden">
          <CardHeader
            title={t('labour.title')}
            subtitle={t('labour.cardSub', {
              pending: f.number(pending.length),
              hours: f.number(pending.reduce((s, r) => s + r.hours, 0))
            })}
            action={addButton}
          />
          {table}
        </Card>
      ) : (
        <>
          <div className="flex justify-end">{addButton}</div>
          {table}
        </>
      )}
      {!embedded && (
        <QuickLabourForm
          onOpen={() => {
            if (canSubmit) setAdding(true);
          }}
        />
      )}
      <RecordDetails
        open={viewed !== null}
        onClose={entry.close}
        title={viewed ? `${viewed.code} · ${f.l(employeeById(viewed.employeeId)?.name)}` : ''}
        subtitle={viewed ? <StatusBadge status={viewed.status ?? 'posted'} /> : undefined}
        fields={
          viewed
            ? [
                { label: t('projects.col.code'), value: codeOf(viewed.projectId) },
                { label: t('labour.col.date'), value: f.date(viewed.date) },
                { label: t('labour.col.employee'), value: f.l(employeeById(viewed.employeeId)?.name) },
                { label: t('labour.col.task'), value: viewed.sourceCode ?? '—' },
                { label: t('labour.col.hours'), value: f.number(viewed.hours) },
                { label: t('labour.col.rate'), value: f.money(viewed.rate) },
                { label: t('labour.col.amount'), value: f.money(viewed.amount) },
                {
                  label: t('recProj.rateSource'),
                  value: viewed.rateSource ? t(`recProj.rateSources.${viewed.rateSource}`) : '—'
                },
                ...(viewed.submittedBy
                  ? [
                      {
                        label: t('recProj.submittedBy'),
                        value: `${f.l(employeeById(viewed.submittedBy)?.name)}${viewed.submittedAt ? ` · ${f.date(viewed.submittedAt)}` : ''}`
                      }
                    ]
                  : []),
                ...(viewed.decidedBy
                  ? [
                      {
                        label: t('recProj.decidedBy'),
                        value: `${f.l(employeeById(viewed.decidedBy)?.name)}${viewed.decidedAt ? ` · ${f.date(viewed.decidedAt)}` : ''}`
                      }
                    ]
                  : []),
                ...(viewed.rejectReason ? [{ label: t('labour.reason'), value: viewed.rejectReason, full: true }] : []),
                ...(viewed.note ? [{ label: t('labour.col.note'), value: f.l(viewed.note), full: true }] : [])
              ]
            : []
        }
        links={
          viewed
            ? [
                { label: codeOf(viewed.projectId), to: `/projects/${viewed.projectId}?tab=financials` },
                ...(viewedTask ? [{ label: viewedTask.code, to: `/technical/tasks?open=${viewedTask.id}` }] : [])
              ]
            : []
        }
        actions={
          viewed?.status === 'submitted' ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<XIcon />}
                disabledReason={decisionReason(viewed)}
                onClick={() => {
                  setRejecting(viewed);
                  entry.close();
                }}
              >
                {t('approvals.reject')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<CheckIcon />}
                disabledReason={decisionReason(viewed)}
                loading={review.pendingInputs.some((v) => v.laborId === viewed.id)}
                onClick={() => decide(viewed, true)}
              >
                {t('labour.approve')}
              </Button>
            </>
          ) : undefined
        }
      />
      {!embedded && <MissingRecord open={entry.openId !== null && !isLoading && !viewed} onClose={entry.close} />}
      <LaborEntryDialog open={adding} onClose={() => setAdding(false)} projectId={projectId} />
      <FormDialog
        schema={qcRejectReasonSchema}
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={t('labour.rejectTitle', { code: rejecting?.code ?? '' })}
        submitLabel={t('approvals.reject')}
        submitTone="danger"
        busy={review.isPending}
        serverError={review.error}
        fields={[{ name: 'reason', label: t('labour.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) => rejecting && decide(rejecting, false, v.reason)}
      />
    </>
  );
}

/** The log-hours form: the rate starts at the employee's cost rate and the amount follows hours × rate. */
function LaborEntryDialog({ open, onClose, projectId }: { open: boolean; onClose: () => void; projectId?: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const projects = useProjects();
  const tasks = useTasks();
  const rates = useLaborRates(open);
  const submit = useCommand(projectsRepository.submitLabor);
  const [project, setProject] = useState(projectId ?? '');
  const [employee, setEmployee] = useState('');
  const [date, setDate] = useState(today());
  const [hours, setHours] = useState('');
  const [rate, setRate] = useState('');
  const [task, setTask] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);

  const reset = () => {
    setProject(projectId ?? '');
    setEmployee('');
    setDate(today());
    setHours('');
    setRate('');
    setTask('');
    setNote('');
    setTried(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  const live = (projects.data ?? []).filter((p: Project) => p.status !== 'completed');
  const chosen = live.find((p) => p.id === project);
  const gate = chosen ? teamBlocker(chosen) : undefined;
  const standard = (rates.data ?? []).find((r) => r.employeeId === employee);
  const effectiveRate = rate === '' ? (standard?.rate ?? 0) : Number(rate);
  const amount = Math.round(Number(hours || 0) * effectiveRate * 100) / 100;
  const projectTasks = (tasks.data ?? []).filter((x) => x.projectId === project);
  const errors = {
    project: !project ? t('validation.required') : gate ? t(gate) : undefined,
    employee: !employee ? t('validation.required') : undefined,
    date: !date ? t('validation.required') : date > today() ? t('labour.err.date') : undefined,
    hours: !(Number(hours) > 0) || Number(hours) > 24 ? t('labour.err.hours') : undefined,
    rate: !(effectiveRate > 0) ? t('projects.labor.invalid') : undefined
  };
  const valid = Object.values(errors).every((e) => !e);
  const show = (key: keyof typeof errors) =>
    tried ? errors[key] : key === 'project' && gate ? errors.project : undefined;

  const save = () => {
    setTried(true);
    if (!valid) return;
    submit.mutate(
      {
        id: project,
        employeeId: employee,
        date,
        hours: Number(hours),
        rate: rate === '' ? undefined : Number(rate),
        taskCode: task || undefined,
        note: note.trim() || undefined
      },
      {
        onSuccess: (entry) => {
          toast.success(t('labour.submittedToast', { code: entry.code }));
          close();
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('labour.log')}
      description={t('labour.logHint')}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" size="sm" loading={submit.isPending} onClick={save}>
            {t('labour.submit')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {!projectId && (
          <Field label={t('projects.pick')} htmlFor="labor-project" required error={show('project')}>
            <Select
              id="labor-project"
              value={project}
              onChange={(e) => {
                setProject(e.target.value);
                setTask('');
              }}
            >
              <option value="">{t('labour.choose')}</option>
              {live.map((p) => (
                <option key={p.id} value={p.id}>
                  {teamBlocker(p) ? `${p.code} · ${t('projects.teamGate.title')}` : p.code}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {projectId && gate && <p className="text-sm text-danger sm:col-span-2">{t(gate)}</p>}
        <Field label={t('labour.col.employee')} htmlFor="labor-employee" required error={show('employee')}>
          <Select id="labor-employee" value={employee} onChange={(e) => setEmployee(e.target.value)}>
            <option value="">{t('labour.choose')}</option>
            {(rates.data ?? []).map((r) => (
              <option key={r.employeeId} value={r.employeeId}>
                {f.l(employeeById(r.employeeId)?.name)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('labour.col.date')} htmlFor="labor-date" required error={show('date')}>
          <Input id="labor-date" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('labour.col.hours')} htmlFor="labor-hours" required error={show('hours')}>
          <NumberInput
            id="labor-hours"
            decimals={2}
            value={hours}
            onChange={setHours}
            invalid={Boolean(show('hours'))}
          />
        </Field>
        <Field label={t('labour.col.task')} htmlFor="labor-task" hint={t('labour.taskHint')}>
          <Select id="labor-task" value={task} onChange={(e) => setTask(e.target.value)} disabled={!project}>
            <option value="">{t('labour.noTask')}</option>
            {projectTasks.map((x) => (
              <option key={x.id} value={x.code}>
                {x.code} · {f.l(x.title)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={t('labour.col.rate')}
          htmlFor="labor-rate"
          error={show('rate')}
          hint={
            standard
              ? t(standard.source === 'salary' ? 'labour.rateFromSalary' : 'labour.rateFromRole', {
                  rate: f.money(standard.rate)
                })
              : t('labour.rateHint')
          }
        >
          <AmountInput
            id="labor-rate"
            value={rate}
            placeholder={standard ? String(standard.rate) : undefined}
            onChange={setRate}
            invalid={Boolean(show('rate'))}
          />
        </Field>
        <Field label={t('labour.col.amount')}>
          <p className="py-1.5 text-sm font-semibold tabular-nums">{f.money(amount)}</p>
        </Field>
        <Field label={t('labour.col.note')} htmlFor="labor-note" className="sm:col-span-2">
          <Textarea id="labor-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
