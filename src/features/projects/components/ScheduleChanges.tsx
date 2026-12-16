import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CalendarClockIcon, CheckIcon, XIcon } from 'lucide-react';
import type { Project, ScheduleChange } from '../../../types/operations';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { projectsRepository } from '../repository';
import { movedSchedule, openScheduleChange, scheduleApprovals, scheduleReviewBlocker } from '../schedule';
import { scheduleChangeSchema, variationDecisionSchema } from '../schemas';

const DAY = 86_400_000;
const causes = [
  'materialShortage',
  'supplierDelay',
  'client',
  'siteAccess',
  'designChange',
  'manpower',
  'consultantApproval',
  'permits',
  'weather',
  'other'
] as const;
const tones = { technicalPending: 'warning', gmPending: 'warning', applied: 'success', rejected: 'danger' } as const;

/** PRJ-03: the reason for moving a phase, or the project's end, and who approves it. */
export function ScheduleChangeDialog({
  p,
  start,
  onClose
}: {
  p: Project;
  start: { phaseId: string; days: number };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const move = useCommand(projectsRepository.reschedulePhase);
  return (
    <FormDialog
      open
      onClose={onClose}
      schema={scheduleChangeSchema}
      serverError={move.error}
      busy={move.isPending}
      title={t('projects.schedule.change')}
      description={t(p.status === 'planning' ? 'projects.schedule.hintPlanning' : 'projects.schedule.hint')}
      submitLabel={t('common.save')}
      initial={{
        phaseId: start.phaseId,
        direction: start.days < 0 ? 'earlier' : 'later',
        days: String(Math.abs(start.days)),
        cause: '',
        reason: ''
      }}
      fields={[
        {
          name: 'phaseId',
          label: t('projects.schedule.what'),
          type: 'select',
          required: true,
          full: true,
          options: [
            { value: 'project', label: t('projects.schedule.projectEnd') },
            ...p.phases.map((ph) => ({ value: ph.id, label: f.l(ph.name) }))
          ]
        },
        {
          name: 'direction',
          label: t('projects.schedule.direction'),
          type: 'select',
          required: true,
          options: [
            { value: 'later', label: t('projects.schedule.later') },
            { value: 'earlier', label: t('projects.schedule.earlier') }
          ]
        },
        { name: 'days', label: t('projects.schedule.days'), type: 'quantity', required: true },
        {
          name: 'cause',
          label: t('projects.delay.cause'),
          type: 'select',
          required: true,
          full: true,
          options: causes.map((c) => ({ value: c, label: t(`projects.delay.causes.${c}`) }))
        },
        { name: 'reason', label: t('projects.schedule.reason'), type: 'textarea', required: true, full: true }
      ]}
      onSubmit={(v) => {
        const days = v.direction === 'earlier' ? -v.days : v.days;
        let waits = false;
        try {
          waits = scheduleApprovals(p, days, movedSchedule(p, v.phaseId, days).endDate).length > 0;
        } catch {
          // The server refuses it with the reason.
        }
        move.mutate(
          { id: p.id, phaseId: v.phaseId, days, cause: v.cause, reason: v.reason },
          {
            onSuccess: () => {
              toast.success(t(waits ? 'projects.schedule.sent' : 'gantt.moved'));
              onClose();
            },
            onError: (e) => toast.error(errorText(t, e))
          }
        );
      }}
    />
  );
}

/** The schedule as execution started against today's, and every change with its reason and decision. */
export function ScheduleChangesCard({ p, canEdit, onChange }: { p: Project; canEdit: boolean; onChange: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const review = useCommand(projectsRepository.reviewSchedule);
  const [deciding, setDeciding] = useState<{ change: ScheduleChange; approve: boolean } | null>(null);
  const changes = p.scheduleChanges ?? [];
  const base = p.scheduleBaseline;
  const open = openScheduleChange(p);
  const moved = (from: string, to: string) =>
    Math.round((new Date(to.slice(0, 10)).getTime() - new Date(from.slice(0, 10)).getTime()) / DAY);
  const diff = (n: number) =>
    n === 0
      ? t('projects.schedule.same')
      : t(n > 0 ? 'projects.plan.late' : 'projects.plan.early', { n: f.number(Math.abs(n)) });
  const decide = (change: ScheduleChange, approve: boolean, comment?: string) =>
    review.mutate(
      { id: p.id, changeId: change.id, approve, comment },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          setDeciding(null);
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  const blocked = !canEdit
    ? t('common.noPermission')
    : p.status === 'completed'
      ? t('opsForms.project.err.completed')
      : open
        ? t('projects.schedule.openChange')
        : undefined;

  return (
    <Card>
      <CardHeader
        title={t('projects.schedule.title')}
        subtitle={
          base ? t('projects.schedule.baselineSince', { date: f.date(base.setAt) }) : t('projects.schedule.noBaseline')
        }
        action={
          <Button size="sm" icon={<CalendarClockIcon />} disabledReason={blocked} onClick={onChange}>
            {t('projects.schedule.change')}
          </Button>
        }
      />
      <div className="space-y-4 px-5 pb-5 text-[13px]">
        {base && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-start">
              <thead className="text-xs text-fg-subtle">
                <tr>
                  <th className="py-1.5 text-start font-medium">{t('gantt.phase')}</th>
                  <th className="py-1.5 text-start font-medium">{t('projects.schedule.baseline')}</th>
                  <th className="py-1.5 text-start font-medium">{t('projects.schedule.current')}</th>
                  <th className="py-1.5 text-end font-medium">{t('projects.schedule.difference')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[
                  ...base.phases.flatMap((b) => {
                    const ph = p.phases.find((x) => x.id === b.id);
                    return ph ? [{ id: b.id, name: f.l(ph.name), from: b.end, to: ph.end }] : [];
                  }),
                  { id: 'project', name: t('projects.schedule.projectEnd'), from: base.endDate, to: p.endDate }
                ].map((r) => {
                  const n = moved(r.from, r.to);
                  return (
                    <tr key={r.id} className={r.id === 'project' ? 'font-medium' : undefined}>
                      <td className="py-1.5">{r.name}</td>
                      <td className="py-1.5 tabular-nums">{f.date(r.from)}</td>
                      <td className="py-1.5 tabular-nums">{f.date(r.to)}</td>
                      <td
                        className={`py-1.5 text-end ${n > 0 ? 'text-danger' : n < 0 ? 'text-success' : 'text-fg-subtle'}`}
                      >
                        {diff(n)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {changes.length === 0 ? (
          <p className="text-fg-subtle">{t('projects.schedule.none')}</p>
        ) : (
          <ul className="space-y-2">
            {changes.map((c) => {
              const phase = p.phases.find((x) => x.id === c.phaseId);
              const why = scheduleReviewBlocker(c, role, user.id);
              const last = c.steps.filter((s) => s.comment);
              return (
                <li key={c.id} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {phase ? f.l(phase.name) : t('projects.schedule.projectEnd')} · {diff(c.days)}
                    </span>
                    <Badge tone={tones[c.status]}>{t(`projects.schedule.status.${c.status}`)}</Badge>
                  </div>
                  <p className="mt-1">
                    {c.cause && <span className="text-fg-subtle">{t(`projects.delay.causes.${c.cause}`)}: </span>}
                    {c.reason}
                  </p>
                  <p className="mt-1 text-xs text-fg-subtle">
                    {f.l(employeeById(c.by)?.name)} · {f.date(c.at)}
                    {c.endAfter.slice(0, 10) !== c.endBefore.slice(0, 10) &&
                      ` · ${t('projects.schedule.endMoves', { from: f.date(c.endBefore), to: f.date(c.endAfter) })}`}
                  </p>
                  {last.map((s) => (
                    <p key={s.stage} className="mt-1 text-xs text-fg-subtle">
                      {f.l(employeeById(s.by ?? '')?.name)}: {s.comment}
                    </p>
                  ))}
                  {c.status.endsWith('Pending') && why !== 'projects.schedule.wrongApprover' && (
                    <div className="mt-2 flex gap-2">
                      <Button
                        size="xs"
                        variant="primary"
                        icon={<CheckIcon />}
                        loading={review.isPending && !deciding}
                        disabledReason={why ? t(why) : undefined}
                        onClick={() =>
                          c.status === 'gmPending' ? setDeciding({ change: c, approve: true }) : decide(c, true)
                        }
                      >
                        {t('projects.schedule.approve')}
                      </Button>
                      <Button
                        size="xs"
                        icon={<XIcon />}
                        disabledReason={why ? t(why) : undefined}
                        onClick={() => setDeciding({ change: c, approve: false })}
                      >
                        {t('projects.schedule.reject')}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {deciding && (
        <FormDialog
          open
          onClose={() => setDeciding(null)}
          schema={variationDecisionSchema}
          serverError={review.error}
          busy={review.isPending}
          title={t(deciding.approve ? 'projects.schedule.approve' : 'projects.schedule.reject')}
          submitLabel={t(deciding.approve ? 'projects.schedule.approve' : 'projects.schedule.reject')}
          submitTone={deciding.approve ? 'primary' : 'danger'}
          fields={[
            {
              name: 'comment',
              label: t(deciding.approve ? 'projects.schedule.evidence' : 'projects.schedule.reason'),
              type: 'textarea',
              required: true,
              full: true
            }
          ]}
          onSubmit={(v) => decide(deciding.change, deciding.approve, v.comment)}
        />
      )}
    </Card>
  );
}
