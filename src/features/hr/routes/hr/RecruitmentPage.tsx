import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, UserSearchIcon, PencilLineIcon, UserXIcon } from 'lucide-react';
import { type Candidate, type CandidateStage, candidateStages } from '../../../../types/backoffice';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { KanbanBoard } from '../../../../components/ui/KanbanBoard';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { useCandidates } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand, optimistic } from '../../../../lib/api/useCommand';
import { candidateKeys } from '../../../../lib/api/queryKeys';
import { hrRepository } from '../../repository';
import { candidateSchema, reasonSchema } from '../../schemas';
import { errorText } from '../../../../lib/api/errorText';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { Badge } from '../../../../components/ui/Badge';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { CandidateEditDialog } from '../../components/HrForms';
import { useHrWrite, byId } from './shared';
import { TableImportButton } from '../../../migration/components/TableImportButton';

export function RecruitmentPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { data, isLoading, isError, refetch } = useCandidates();
  const move = useCommand(hrRepository.moveCandidate, undefined, {
    optimistic: [
      optimistic<Candidate[], { id: string; stage: CandidateStage; reason?: string }>(
        candidateKeys.list(),
        (rows, { id, stage, reason }) =>
          rows.map((c) => (c.id === id ? { ...c, stage, rejectionReason: reason ?? c.rejectionReason } : c))
      )
    ]
  });
  const add = useCommand(hrRepository.addCandidate);
  const hrWrite = useHrWrite();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Candidate | null>(null);
  const [rejecting, setRejecting] = useState<Candidate | null>(null);
  const rows = data ?? [];
  const canEditCandidates = hrWrite('updateCandidate');
  const canMoveCandidates = hrWrite('moveCandidate');
  const { record: viewing, open, close } = useOpenRecord(data, byId);

  return (
    <div className={page}>
      <PageHeader
        title={t('hr.rec.title')}
        description={t('hr.rec.subtitle')}
        actions={
          <>
            <TableImportButton entities={['candidates']} />
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setAdding(true)}
              disabledReason={hrWrite('addCandidate') ? undefined : t('hr.onlyHrManager')}
            >
              {t('hr.rec.new')}
            </Button>
          </>
        }
      />

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <div className="flex gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-80 w-[280px] rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={UserSearchIcon} title={t('hr.rec.emptyTitle')} />
        </Card>
      ) : (
        <KanbanBoard<Candidate, CandidateStage>
          columns={candidateStages.map((s) => ({ id: s, label: t(`hr.rec.${s}`) }))}
          items={rows}
          getId={(c) => c.id}
          getColumn={(c) => c.stage}
          canMove={hrWrite('moveCandidate')}
          onMove={(c, stage) =>
            move.mutate({ id: c.id, stage }, { onError: (error) => toast.error(errorText(t, error)) })
          }
          renderCard={(c) => (
            <article className="rounded-lg border border-line bg-surface p-3 shadow-card">
              <button
                type="button"
                className="block w-full text-start text-[13px] font-medium hover:text-accent hover:underline"
                onKeyDown={(event) => event.stopPropagation()}
                onClick={() => open(c)}
              >
                {f.l(c.name)}
              </button>
              <p className="text-xs text-fg-muted">{f.l(c.position)}</p>
              {c.stage === 'rejected' && c.rejectionReason && (
                <p className="mt-1 text-[11px] text-danger">
                  {t('hr.rec.rejectedBecause', { reason: c.rejectionReason })}
                </p>
              )}
              <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[11px] text-fg-subtle">
                <span>{c.source}</span>
                <span className="flex items-center gap-1">
                  <span className="tabular-nums">★ {f.number(c.rating)}</span>
                  {canEditCandidates && (
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<PencilLineIcon />}
                      aria-label={t('hr.cand.title')}
                      onKeyDown={(event) => event.stopPropagation()}
                      onClick={() => setEditing(c)}
                    >
                      {t('hr.cand.edit')}
                    </Button>
                  )}
                  {canMoveCandidates && c.stage !== 'rejected' && c.stage !== 'hired' && (
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<UserXIcon />}
                      onKeyDown={(event) => event.stopPropagation()}
                      onClick={() => setRejecting(c)}
                    >
                      {t('hr.rec.reject')}
                    </Button>
                  )}
                </span>
              </div>
            </article>
          )}
        />
      )}
      <FormDialog
        schema={candidateSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('hr.rec.new')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        fields={[
          { name: 'name', label: t('hr.rec.name'), required: true, full: true },
          { name: 'position', label: t('hr.col.title'), required: true },
          { name: 'source', label: t('hr.rec.source'), required: true }
        ]}
        onSubmit={(v) =>
          add.mutate(
            { name: { en: v.name, ar: v.name }, position: { en: v.position, ar: v.position }, source: v.source },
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
      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${f.l(viewing.name)} · ${f.l(viewing.position)}` : ''}
        subtitle={
          viewing && (
            <Badge tone={viewing.stage === 'rejected' ? 'danger' : viewing.stage === 'hired' ? 'success' : 'info'} dot>
              {t(`hr.rec.${viewing.stage}`)}
            </Badge>
          )
        }
        fields={
          viewing
            ? [
                { label: t('hr.details.stage'), value: t(`hr.rec.${viewing.stage}`) },
                { label: t('hr.details.appliedOn'), value: f.date(viewing.appliedAt) },
                { label: t('hr.rec.source'), value: viewing.source },
                { label: t('hr.cand.rating'), value: `★ ${f.number(viewing.rating)}` },
                { label: t('lead.email'), value: viewing.email },
                { label: t('partners.col.phone'), value: <span dir="ltr">{viewing.phone}</span> },
                ...(viewing.rejectionReason
                  ? [{ label: t('hr.rec.rejectReason'), value: viewing.rejectionReason, full: true }]
                  : []),
                { label: t('hr.cand.notes'), value: viewing.notes, full: true }
              ]
            : []
        }
        actions={
          viewing && (
            <>
              {canMoveCandidates && viewing.stage !== 'rejected' && viewing.stage !== 'hired' && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<UserXIcon />}
                  onClick={() => {
                    setRejecting(viewing);
                    close();
                  }}
                >
                  {t('hr.rec.reject')}
                </Button>
              )}
              <Button
                size="sm"
                icon={<PencilLineIcon />}
                disabledReason={canEditCandidates ? undefined : t('hr.onlyHrManager')}
                onClick={() => {
                  setEditing(viewing);
                  close();
                }}
              >
                {t('hr.cand.edit')}
              </Button>
            </>
          )
        }
      />
      <CandidateEditDialog candidate={editing} onClose={() => setEditing(null)} />
      <FormDialog
        key={rejecting?.id ?? 'rejecting-none'}
        schema={reasonSchema}
        serverError={move.error}
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t('hr.rec.rejectTitle')}
        description={rejecting ? `${f.l(rejecting.name)} · ${f.l(rejecting.position)}` : undefined}
        submitLabel={t('hr.rec.reject')}
        submitTone="danger"
        busy={move.isPending}
        fields={[
          {
            name: 'reason',
            label: t('hr.rec.rejectReason'),
            type: 'textarea',
            required: true,
            hint: t('hr.rec.rejectHint')
          }
        ]}
        onSubmit={(v) =>
          rejecting &&
          move.mutate(
            { id: rejecting.id, stage: 'rejected', reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('hr.rec.rejectedToast'));
                setRejecting(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
