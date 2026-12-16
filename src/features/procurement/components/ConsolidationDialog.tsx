import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { GitMergeIcon } from 'lucide-react';
import { materialRequestKeys } from '../../../lib/api/queryKeys';
import { errorText } from '../../../lib/api/errorText';
import { useCommand, useList } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useProjectCode } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Field, Textarea } from '../../../components/ui/Input';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { procurementRepository } from '../repository';

/**
 * PRJ-05: approved lines still to buy, by item. Procurement or the store picks lines of one item from several
 * requests (and projects) and raises one purchase request for them; each project keeps its share of the line.
 */
export function ConsolidationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  const groups = useList([...materialRequestKeys.all, 'consolidation'], procurementRepository.listConsolidationLines, {
    enabled: open
  });
  const consolidate = useCommand(procurementRepository.consolidateMaterialLines);
  const [model, setModel] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const close = () => {
    setModel('');
    setPicked([]);
    setNote('');
    onClose();
  };
  const toggle = (groupModel: string, key: string) => {
    // One item at a time: picking a line of another item starts over.
    const same = groupModel === model;
    setModel(groupModel);
    setPicked((now) => {
      const base = same ? now : [];
      return base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
    });
  };
  const submit = () =>
    consolidate.mutate(
      {
        lines: picked.map((k) => {
          const [mrId, lineId] = k.split('|');
          return { mrId, lineId };
        }),
        ...(note.trim() ? { note: note.trim() } : {})
      },
      {
        onSuccess: (pr) => {
          toast.success(t('proc.consolidate.done', { code: pr.code }));
          close();
        },
        onError: (e: unknown) => toast.error(errorText(t, e))
      }
    );
  const list = groups.data ?? [];
  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={t('proc.consolidate.title')}
      description={t('proc.consolidate.hint')}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={consolidate.isPending}
            disabledReason={picked.length < 2 ? t('proc.consolidate.err.lines') : undefined}
            onClick={submit}
          >
            {t('proc.consolidate.action')}
          </Button>
        </>
      }
    >
      {!groups.isLoading && list.length === 0 ? (
        <EmptyState icon={GitMergeIcon} title={t('proc.consolidate.empty')} />
      ) : (
        <div className="space-y-4">
          {list.map((g) => (
            <section key={g.model} className="rounded-lg border border-line">
              <header className="flex justify-between gap-3 border-b border-line px-3 py-2 text-[13px] font-medium">
                <span>
                  {f.l(g.name)} <span className="font-mono text-xs text-fg-subtle">{g.model}</span>
                </span>
                <span className="tabular-nums">{t('proc.consolidate.total', { qty: f.number(g.qty) })}</span>
              </header>
              <ul className="divide-y divide-line text-[13px]">
                {g.lines.map((l) => {
                  const key = `${l.mrId}|${l.lineId}`;
                  return (
                    <li key={key}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
                        <input
                          type="checkbox"
                          checked={model === g.model && picked.includes(key)}
                          onChange={() => toggle(g.model, key)}
                        />
                        <span className="font-mono text-xs">{l.mrCode}</span>
                        <span className="min-w-0 flex-1 truncate">{codeOf(l.projectId)}</span>
                        {l.priority !== 'normal' && <StatusBadge status={l.priority} />}
                        <span className="text-xs text-fg-subtle">{l.neededBy ? f.date(l.neededBy) : ''}</span>
                        <span className="tabular-nums">{f.number(l.qty)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <Field label={t('proc.consolidate.note')}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </Field>
        </div>
      )}
    </Dialog>
  );
}
