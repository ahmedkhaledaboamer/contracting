import type { LeaveRequest } from '../../types/backoffice';
import type { MemberAvailability, Project, ProjectTeamMember, TechTask, TeamAssignment } from '../../types/operations';

/** The team fields a proposal sets on a project. */
export interface TeamInput {
  engineerId: string;
  supervisorId: string;
  technicianIds: string[];
}

export function teamMembers({ engineerId, supervisorId, technicianIds }: TeamInput): ProjectTeamMember[] {
  return [
    { employeeId: engineerId, role: 'engineer' as const },
    { employeeId: supervisorId, role: 'supervisor' as const },
    ...technicianIds.map((employeeId) => ({ employeeId, role: 'technician' as const }))
  ].filter((m) => m.employeeId);
}

export function teamInputOf(members: ProjectTeamMember[]): TeamInput {
  return {
    engineerId: members.find((m) => m.role === 'engineer')?.employeeId ?? '',
    supervisorId: members.find((m) => m.role === 'supervisor')?.employeeId ?? '',
    technicianIds: members.filter((m) => m.role === 'technician').map((m) => m.employeeId)
  };
}

const day = (iso: string) => iso.slice(0, 10);

/** Approved leave that overlaps the dates, compared by calendar day. */
export function overlappingLeave(leave: LeaveRequest[], employeeId: string, from: string, to: string) {
  return leave.filter(
    (l) => l.employeeId === employeeId && l.status === 'approved' && day(l.from) <= day(to) && day(l.to) >= day(from)
  );
}

const live = (p: Project) => p.status !== 'completed' && p.status !== 'onHold';
const onTeam = (p: Project, id: string) => p.engineerId === id || p.supervisorId === id || p.technicianIds.includes(id);

/** Availability for each employee over the dates: leave from HR, plus live projects and open tasks. */
export function availabilityFor(
  employeeIds: string[],
  from: string,
  to: string,
  data: { leave: LeaveRequest[]; projects: Project[]; tasks: TechTask[]; excludeProjectId?: string }
): MemberAvailability[] {
  return employeeIds.map((employeeId) => ({
    employeeId,
    leave: overlappingLeave(data.leave, employeeId, from, to).map((l) => ({ code: l.code, from: l.from, to: l.to })),
    activeProjects: data.projects.filter((p) => p.id !== data.excludeProjectId && live(p) && onTeam(p, employeeId))
      .length,
    openTasks: data.tasks.filter((t) => t.assigneeId === employeeId && t.status !== 'done').length
  }));
}

/** Members on approved leave during the dates; proposing them needs a note. */
export const onLeave = (availability: MemberAvailability[], members: ProjectTeamMember[]) =>
  availability.filter((a) => a.leave.length > 0 && members.some((m) => m.employeeId === a.employeeId));

/** Legacy projects without an assignment record count as approved. */
export const teamStatus = (assignment?: TeamAssignment) => assignment?.status ?? 'approved';

/** Members of the team who are on approved leave during the project dates. */
export const membersOnLeave = (availability: MemberAvailability[], team: TeamInput) =>
  onLeave(availability, teamMembers(team));

/** A team is ready to propose when every role is filled and anyone on leave is explained. */
export const teamReady = (team: TeamInput, availability: MemberAvailability[], note: string) =>
  Boolean(team.engineerId && team.supervisorId && team.technicianIds.length) &&
  (membersOnLeave(availability, team).length === 0 || note.trim().length >= 3);

/** Project teams proposed by the Project Manager, waiting for the Technical Manager. */
export const pendingTeams = (projects: Project[]) => projects.filter((p) => p.teamAssignment?.status === 'pending');

/**
 * Execution (technical tasks, site check-in, material requests, progress) may start only once the Technical
 * Manager has approved a team. A re-proposal on an approved project keeps the approved team working until it is
 * decided. Legacy projects without an assignment record count as approved.
 */
function teamCleared(p: Pick<Project, 'teamAssignment'>): boolean {
  const a = p.teamAssignment;
  return !a || a.status === 'approved' || a.history.some((h) => h.action === 'approved');
}

/** Translation key explaining why execution is blocked on the project, or undefined when it may run. */
export const teamBlocker = (p: Pick<Project, 'teamAssignment'>) =>
  teamCleared(p) ? undefined : 'projects.blocked.teamPending';
