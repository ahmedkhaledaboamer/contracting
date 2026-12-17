import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, TriangleAlertIcon, UsersIcon, XIcon } from 'lucide-react';
import type { MemberAvailability, Project, ProjectTeamMember } from '../../../types/operations';
import { usePermission } from '../../../hooks/usePermission';
import { useEmployeeById, useTeams } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { mayCall } from '../../../lib/accessPolicy';
import { cn } from '../../../lib/cn';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Field, Select, Textarea } from '../../../components/ui/Input';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { projectsRepository } from '../repository';
import { qcRejectReasonSchema } from '../schemas';
import { membersOnLeave, teamInputOf, teamReady, teamStatus, type TeamInput } from '../team';
import { useTeamAvailability } from '../useTeamAvailability';

/** A short availability line for one person: leave in the dates, or their current load. */
function useAvailabilityText() {
  const { t } = useTranslation();
  const f = useFormat();
  return (a?: MemberAvailability) => {
    if (!a) return '';
    if (a.leave.length)
      return t('projects.team.onLeave', {
        dates: a.leave.map((l) => `${f.date(l.from, 'short')} – ${f.date(l.to, 'short')}`).join(f.isRtl ? '، ' : ', ')
      });
    return t('projects.team.load', { projects: f.number(a.activeProjects), tasks: f.number(a.openTasks) });
  };
}

interface TeamPickerProps {
  idPrefix: string;
  value: TeamInput;
  onChange: (value: TeamInput) => void;
  availability: MemberAvailability[];
  note: string;
  onNoteChange: (note: string) => void;
}

/** Engineer, supervisor and technicians, each with leave and load from HR for the project dates. */
export function TeamPicker({ idPrefix, value, onChange, availability, note, onNoteChange }: TeamPickerProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const { teamByRole, fieldTeam } = useTeams();
  const describe = useAvailabilityText();
  const byId = useMemo(() => new Map(availability.map((a) => [a.employeeId, a])), [availability]);
  const name = (id: string) => f.l(employeeById(id)?.name);
  const option = (id: string) => {
    const a = byId.get(id);
    return a ? `${name(id)} · ${describe(a)}` : name(id);
  };
  const away = membersOnLeave(availability, value);
  const set = (patch: Partial<TeamInput>) => onChange({ ...value, ...patch });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t('projects.engineer')} htmlFor={`${idPrefix}-engineer`} required>
        <Select
          id={`${idPrefix}-engineer`}
          value={value.engineerId}
          onChange={(e) => set({ engineerId: e.target.value })}
        >
          <option value="">{t('common.choose')}</option>
          {teamByRole.projectEngineer.map((id) => (
            <option key={id} value={id}>
              {option(id)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('projects.supervisor')} htmlFor={`${idPrefix}-supervisor`} required>
        <Select
          id={`${idPrefix}-supervisor`}
          value={value.supervisorId}
          onChange={(e) => set({ supervisorId: e.target.value })}
        >
          <option value="">{t('common.choose')}</option>
          {teamByRole.siteSupervisor.map((id) => (
            <option key={id} value={id}>
              {option(id)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('projects.technicians')} required className="sm:col-span-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('projects.technicians')}>
          {fieldTeam.map((id) => {
            const on = value.technicianIds.includes(id);
            const a = byId.get(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                title={describe(a)}
                onClick={() =>
                  set({
                    technicianIds: on ? value.technicianIds.filter((x) => x !== id) : [...value.technicianIds, id]
                  })
                }
                className={cn(
                  'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                  on
                    ? 'border-accent/40 bg-primary-soft text-accent'
                    : 'border-line bg-surface text-fg-muted hover:bg-surface-2'
                )}
              >
                {a?.leave.length ? <TriangleAlertIcon className="size-3 text-warning" aria-hidden /> : null}
                {name(id)}
                {a && (
                  <span className="text-[10.5px] tabular-nums text-fg-subtle">
                    {t('projects.team.loadShort', { n: f.number(a.activeProjects + a.openTasks) })}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-fg-subtle">{t('projects.team.availabilityHint')}</p>
      </Field>
      {away.length > 0 && (
        <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3 sm:col-span-2" role="alert">
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-warning">
            <TriangleAlertIcon className="size-4" />
            {t('projects.team.leaveWarning')}
          </p>
          <ul className="space-y-0.5 text-xs text-fg-muted">
            {away.map((a) => (
              <li key={a.employeeId}>
                {name(a.employeeId)}: {describe(a)}
              </li>
            ))}
          </ul>
          <Field
            label={t('projects.team.note')}
            htmlFor={`${idPrefix}-note`}
            required
            error={note.trim().length >= 3 ? undefined : t('projects.team.noteRequired')}
          >
            <Textarea id={`${idPrefix}-note`} rows={2} value={note} onChange={(e) => onNoteChange(e.target.value)} />
          </Field>
        </div>
      )}
    </div>
  );
}

function MemberList({ members }: { members: ProjectTeamMember[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  return (
    <ul className="flex flex-wrap gap-1.5">
      {members.map((m) => (
        <li key={`${m.role}-${m.employeeId}`}>
          <Badge>
            {f.l(employeeById(m.employeeId)?.name)} · {t(`projects.team.roles.${m.role}`)}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

/** The PM proposes the team; the Technical Manager approves or rejects it with a reason. */
export function TeamAssignmentCard({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const { role, user } = usePermission();
  const a = p.teamAssignment;
  const status = teamStatus(a);
  const [proposing, setProposing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const current = { engineerId: p.engineerId, supervisorId: p.supervisorId, technicianIds: p.technicianIds };
  const [team, setTeam] = useState<TeamInput>(current);
  const [note, setNote] = useState('');
  const availability = useTeamAvailability(p.startDate, p.endDate, p.id, proposing);
  const propose = useCommand(projectsRepository.proposeTeam);
  const decide = useCommand(projectsRepository.decideTeam);
  const canPropose = mayCall(role, 'projects', 'proposeTeam', false) && p.status !== 'completed';
  const canDecide = mayCall(role, 'projects', 'decideTeam', false);
  const own = a?.proposedBy === user.id;
  const name = (id?: string) => (id === 'system' ? t('projects.delay.system') : f.l(employeeById(id ?? '')?.name));
  const failed = (error: unknown) => toast.error(errorText(t, error));

  const open = () => {
    setTeam(a?.status === 'pending' ? teamInputOf(a.members) : current);
    setNote('');
    setProposing(true);
  };
  const submit = () =>
    propose.mutate(
      { id: p.id, ...team, note: note.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(t('projects.team.proposed'));
          setProposing(false);
        },
        onError: failed
      }
    );
  const approve = () =>
    decide.mutate(
      { id: p.id, approve: true },
      { onSuccess: () => toast.success(t('common.updated')), onError: failed }
    );

  return (
    <Card>
      <CardHeader
        title={t('projects.team.title')}
        subtitle={t('projects.team.subtitle')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={status} />
            {canPropose && (
              <Button size="sm" icon={<UsersIcon />} onClick={open}>
                {t('projects.team.propose')}
              </Button>
            )}
            {canDecide && status === 'pending' && (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<CheckIcon />}
                  loading={decide.isPending}
                  disabledReason={own ? t('projects.team.ownProposal') : undefined}
                  onClick={approve}
                >
                  {t('approvals.approve')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<XIcon />}
                  disabledReason={own ? t('projects.team.ownProposal') : undefined}
                  onClick={() => setRejecting(true)}
                >
                  {t('approvals.reject')}
                </Button>
              </>
            )}
          </div>
        }
      />
      <div className="space-y-3 px-5 pb-5 text-[13px]">
        {!a ? (
          <p className="text-fg-subtle">{t('projects.team.legacy')}</p>
        ) : (
          <>
            {a.status === 'pending' && (
              <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
                <p className="font-medium">{t('projects.team.pendingTitle')}</p>
                <MemberList members={a.members} />
              </div>
            )}
            <dl className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-fg-subtle">{t('projects.team.proposedBy')}</dt>
                <dd className="font-medium">
                  {name(a.proposedBy)} · {f.date(a.proposedAt)}
                </dd>
              </div>
              {a.decidedBy && (
                <div>
                  <dt className="text-xs text-fg-subtle">{t('projects.team.decidedBy')}</dt>
                  <dd className="font-medium">
                    {name(a.decidedBy)} · {f.date(a.decidedAt ?? '')}
                  </dd>
                </div>
              )}
              {a.note && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-fg-subtle">{t('projects.team.note')}</dt>
                  <dd>{a.note}</dd>
                </div>
              )}
              {a.reason && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-fg-subtle">{t('projects.team.reason')}</dt>
                  <dd>{a.reason}</dd>
                </div>
              )}
            </dl>
            <div>
              <p className="mb-1 text-xs font-medium text-fg-subtle">{t('projects.team.history')}</p>
              <ol className="space-y-1 text-xs text-fg-muted">
                {a.history
                  .slice()
                  .reverse()
                  .map((h, i) => (
                    <li key={`${h.at}-${i}`}>
                      {f.date(h.at)} · {t(`projects.team.events.${h.action}`)} · {name(h.by)}
                      {h.note ? ` · ${h.note}` : ''}
                    </li>
                  ))}
              </ol>
            </div>
          </>
        )}
      </div>

      <Dialog
        open={proposing}
        onClose={() => setProposing(false)}
        size="lg"
        title={t('projects.team.propose')}
        description={t('projects.team.proposeHint')}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setProposing(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={propose.isPending}
              disabled={!teamReady(team, availability.data ?? [], note)}
              onClick={submit}
            >
              {t('projects.team.submit')}
            </Button>
          </>
        }
      >
        <TeamPicker
          idPrefix="team"
          value={team}
          onChange={setTeam}
          availability={availability.data ?? []}
          note={note}
          onNoteChange={setNote}
        />
      </Dialog>
      <FormDialog
        schema={qcRejectReasonSchema}
        serverError={decide.error}
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={t('projects.team.rejectTitle')}
        submitLabel={t('approvals.reject')}
        submitTone="danger"
        busy={decide.isPending}
        fields={[{ name: 'reason', label: t('projects.team.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) =>
          decide.mutate(
            { id: p.id, approve: false, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setRejecting(false);
              },
              onError: failed
            }
          )
        }
      />
    </Card>
  );
}
