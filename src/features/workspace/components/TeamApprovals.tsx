import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, InboxIcon, XIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { Project } from '../../../types/operations';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useProjects } from '../../operations/api';
import { projectsRepository } from '../../projects/repository';
import { qcRejectReasonSchema } from '../../projects/schemas';
import { pendingTeams } from '../../projects/team';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';

const projectId = (p: Project) => p.id;
const projectKeys = (p: Project) => [p.code];

export function TeamApprovals() {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<Project>();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const projects = useProjects();
  const [rejecting, setRejecting] = useState<Project | null>(null);
  const decide = useCommand(projectsRepository.decideTeam);
  const canDecide = mayCall(role, 'projects', 'decideTeam', false);
  const rows = useMemo(() => pendingTeams(projects.data ?? []), [projects.data]);
  const details = useOpenRecord(projects.data ? rows : undefined, projectId, { keys: projectKeys });
  const recordLinks = useRecordLinks();
  const failed = (error: unknown) => toast.error(errorText(t, error));

  const decisionButtons = (p: Project) => {
    const reason = !canDecide
      ? t('approvals.ops.notYours')
      : p.teamAssignment?.proposedBy === user.id
        ? t('projects.team.ownProposal')
        : undefined;
    return (
      <>
        <Button
          size="xs"
          variant="primary"
          icon={<CheckIcon />}
          disabledReason={reason}
          onClick={() =>
            decide.mutate(
              { id: p.id, approve: true },
              {
                onSuccess: () => toast.success(t('common.updated')),
                onError: (error) => toast.error(errorText(t, error))
              }
            )
          }
        >
          {t('approvals.approve')}
        </Button>
        <Button size="xs" variant="ghost" icon={<XIcon />} disabledReason={reason} onClick={() => setRejecting(p)}>
          {t('approvals.reject')}
        </Button>
      </>
    );
  };

  const columns = useMemo<ColumnDef<Project>[]>(
    () => [
      {
        id: 'code',
        accessorFn: (p) => p.code,
        header: t('approvals.ops.code'),
        meta: { label: t('approvals.ops.code') },
        cell: ({ row }) => (
          <Link
            to="/projects/$projectId"
            params={{ projectId: row.original.id }}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs text-accent hover:underline"
          >
            {row.original.code}
          </Link>
        )
      },
      k.text('title', t('projects.col.title'), (p) => f.l(p.title), true),
      k.text('members', t('projects.team.members'), (p) =>
        (p.teamAssignment?.members ?? [])
          .map((m) => `${f.l(employeeById(m.employeeId)?.name)} (${t(`projects.team.roles.${m.role}`)})`)
          .join(f.isRtl ? '، ' : ', ')
      ),
      k.employee('proposedBy', t('projects.team.proposedBy'), (p) => p.teamAssignment?.proposedBy ?? ''),
      k.date('proposedAt', t('approvals.col.requested'), (p) => p.teamAssignment?.proposedAt),
      k.text('note', t('projects.team.note'), (p) => p.teamAssignment?.note ?? '—'),
      k.actions(decisionButtons)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, t, f, employeeById, canDecide, user.id, decide]
  );

  return (
    <>
      <DataTable<Project>
        data={rows}
        columns={columns}
        getRowId={(p) => p.id}
        isLoading={projects.isLoading}
        isError={projects.isError}
        onRetry={() => void projects.refetch()}
        onRowClick={details.open}
        emptyState={
          <EmptyState icon={InboxIcon} title={t('approvals.teamEmpty')} description={t('projects.team.subtitle')} />
        }
      />
      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.title)}`}
          subtitle={t('approvals.tabTeam')}
          fields={[
            {
              label: t('projects.team.proposedBy'),
              value: f.l(employeeById(details.record.teamAssignment?.proposedBy ?? '')?.name)
            },
            {
              label: t('approvals.col.requested'),
              value: details.record.teamAssignment?.proposedAt
                ? f.date(details.record.teamAssignment.proposedAt)
                : undefined
            },
            { label: t('projects.team.note'), value: details.record.teamAssignment?.note, full: true }
          ]}
          links={recordLinks([{ nav: 'projects', label: t('recSales.project'), to: `/projects/${details.record.id}` }])}
          actions={decisionButtons(details.record)}
        >
          <section>
            <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('projects.team.members')}</h3>
            <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
              {(details.record.teamAssignment?.members ?? []).map((m) => (
                <li key={`${m.employeeId}-${m.role}`} className="flex justify-between gap-3 px-3 py-1.5">
                  <span>{f.l(employeeById(m.employeeId)?.name)}</span>
                  <span className="text-fg-muted">{t(`projects.team.roles.${m.role}`)}</span>
                </li>
              ))}
            </ul>
          </section>
        </RecordDetails>
      )}
      <FormDialog
        schema={qcRejectReasonSchema}
        serverError={decide.error}
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={t('projects.team.rejectTitle')}
        submitLabel={t('approvals.reject')}
        submitTone="danger"
        busy={decide.isPending}
        fields={[{ name: 'reason', label: t('projects.team.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) =>
          rejecting &&
          decide.mutate(
            { id: rejecting.id, approve: false, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setRejecting(null);
              },
              onError: failed
            }
          )
        }
      />
    </>
  );
}
