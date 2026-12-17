import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HistoryIcon } from 'lucide-react';
import type { ChangeHistoryEntry } from '../../../types/history';
import { useFormat } from '../../../lib/format';
import { useEmployeeById } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useProjectHistory } from '../costingApi';

/** Who changed the budget, the estimate or an approval on a project, when, from what, to what and why. */
export function HistoryDialog({
  projectId,
  title,
  open,
  onClose
}: {
  projectId: string;
  title: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const { data, isLoading, isError, refetch } = useProjectHistory(projectId, open);
  const value = (v: ChangeHistoryEntry['from']) =>
    v === undefined || v === '' ? '—' : typeof v === 'number' ? f.money(v) : v;
  return (
    <Dialog open={open} onClose={onClose} size="lg" title={t('history.title')} description={title}>
      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-40 rounded-lg" />
      ) : !data?.length ? (
        <EmptyState icon={HistoryIcon} title={t('history.empty')} />
      ) : (
        <ol className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {data.map((h) => (
            <li key={h.id} className="space-y-1 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {t(`history.subject.${h.subject}`)} · {t(`history.field.${h.field}`, { defaultValue: h.field })}{' '}
                  <span className="font-mono text-xs text-fg-subtle">{h.recordCode}</span>
                </span>
                {h.kind === 'change' ? (
                  <span className="tabular-nums">
                    {value(h.from)} → {value(h.to)}
                  </span>
                ) : (
                  <StatusBadge status={h.kind} />
                )}
              </div>
              <p className="text-xs text-fg-subtle">
                {t('history.by', {
                  name:
                    h.actorId === 'system'
                      ? t('insights.audit.system')
                      : f.l(employeeById(h.actorId)?.name) || h.actorId,
                  date: `${f.date(h.at)} ${f.time(h.at)}`
                })}
                {h.reason && <span className="ms-1 text-fg-muted">· {h.reason}</span>}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

/** A "History" button that opens the project's version history. */
export function HistoryButton({ projectId, title }: { projectId: string; title: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="xs"
        variant="secondary"
        icon={<HistoryIcon />}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {t('history.open')}
      </Button>
      <HistoryDialog projectId={projectId} title={title} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
