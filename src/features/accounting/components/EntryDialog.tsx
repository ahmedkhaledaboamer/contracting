import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PaperclipIcon, Undo2Icon } from 'lucide-react';
import { useEmployeeById, useProjectCode } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { accountingRepository } from '../repository';
import { reverseFormSchema } from '../schemas';
import { useAccounts, useCanPost, useEntries } from '../api';
import { SourceLink } from './BooksShared';
import { useAed } from './booksFormat';
import { EntryEditor } from './EntryEditor';

/**
 * One journal entry: header, lines, source document and reversal links. Drafts can be edited, posted or deleted;
 * a posted entry can only be reversed.
 */
export function EntryDialog({
  entryId,
  onClose,
  onOpen
}: {
  entryId: string | null;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const employeeById = useEmployeeById();
  const projectCode = useProjectCode();
  const canPost = useCanPost();
  const entries = useEntries();
  const accounts = useAccounts();
  const [editing, setEditing] = useState(false);
  const [reversing, setReversing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const post = useCommand(accountingRepository.postEntry);
  const reverse = useCommand(accountingRepository.reverseEntry);
  const remove = useCommand(accountingRepository.deleteEntry);
  const entry = entries.data?.find((e) => e.id === entryId);
  const codeOf = (id?: string) => entries.data?.find((e) => e.id === id)?.code ?? '';
  const accountOf = (id: string) => accounts.data?.find((a) => a.id === id);
  const nameOf = (id?: string) => (!id || id === 'system' ? t('acct.je.system') : f.l(employeeById(id)?.name));

  if (!entry) return <Dialog open={false} onClose={onClose} title="" />;
  const debit = entry.lines.reduce((s, l) => s + l.debit, 0);
  const credit = entry.lines.reduce((s, l) => s + l.credit, 0);
  const fail = (error: unknown) => toast.error(errorText(t, error));

  if (editing)
    return <EntryEditor open entry={entry} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />;

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        size="xl"
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm">{entry.code}</span>
            <Badge tone={entry.status === 'posted' ? 'success' : 'warning'} dot>
              {t(`acct.status.${entry.status}`)}
            </Badge>
            <Badge>{t(`acct.sources.${entry.source}`)}</Badge>
          </span>
        }
        description={`${f.date(entry.date)} · ${entry.reference} · ${entry.memo}`}
        footer={
          canPost && (
            <>
              {entry.status === 'draft' && (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(true)}>
                    {t('acct.je.delete')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                    {t('acct.je.edit')}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    loading={post.isPending}
                    onClick={() =>
                      post.mutate(
                        { id: entry.id },
                        {
                          onSuccess: () => toast.success(t('acct.je.postedToast', { code: entry.code })),
                          onError: fail
                        }
                      )
                    }
                  >
                    {t('acct.je.post')}
                  </Button>
                </>
              )}
              {entry.status === 'posted' && !entry.reversedBy && !entry.reversalOf && (
                <Button size="sm" variant="secondary" icon={<Undo2Icon />} onClick={() => setReversing(true)}>
                  {t('acct.je.reverse')}
                </Button>
              )}
            </>
          )
        }
      >
        <div className="space-y-4 text-[13px]">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-fg-muted">
            <span>
              {t('acct.je.sourceDoc')}: <SourceLink entry={entry} />
            </span>
            <span>{t('acct.je.createdBy', { name: nameOf(entry.createdBy) })}</span>
            {entry.postedAt && (
              <span>{t('acct.je.postedBy', { name: nameOf(entry.postedBy), date: f.date(entry.postedAt) })}</span>
            )}
          </div>
          {(entry.reversalOf || entry.reversedBy || entry.movedFrom) && (
            <div className="flex flex-wrap gap-2">
              {entry.reversalOf && (
                <Button size="xs" variant="soft" onClick={() => onOpen(entry.reversalOf!)}>
                  {t('acct.je.reversalOf', { code: codeOf(entry.reversalOf) })}
                </Button>
              )}
              {entry.reversedBy && (
                <Button size="xs" variant="soft" onClick={() => onOpen(entry.reversedBy!)}>
                  {t('acct.je.reversedBy', { code: codeOf(entry.reversedBy) })}
                </Button>
              )}
              {entry.movedFrom && (
                <Badge tone="info">{t('acct.je.movedFrom', { date: f.date(entry.movedFrom) })}</Badge>
              )}
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-xs text-fg-subtle">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t('acct.account')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('acct.project')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('acct.je.lineMemo')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('acct.debit')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('acct.credit')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entry.lines.map((l) => {
                  const account = accountOf(l.accountId);
                  return (
                    <tr key={l.id}>
                      <td className="px-3 py-2">
                        <span className="font-mono text-xs text-fg-muted">{account?.code}</span>{' '}
                        {account ? f.l(account.name) : ''}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{l.projectId ? projectCode(l.projectId) : ''}</td>
                      <td className="px-3 py-2 text-fg-muted">{l.memo}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{l.debit ? aed(l.debit) : ''}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{l.credit ? aed(l.credit) : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-line font-semibold">
                <tr>
                  <td className="px-3 py-2" colSpan={3}>
                    {t('acct.total')}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">{aed(debit)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{aed(credit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="flex items-center gap-2 text-xs text-fg-subtle">
            <PaperclipIcon className="size-3.5" />
            {t('acct.je.attachments')}: {entry.attachments.length ? entry.attachments.join(', ') : '—'}
          </p>
        </div>
      </Dialog>

      <FormDialog
        schema={reverseFormSchema}
        serverError={reverse.error}
        open={reversing}
        onClose={() => setReversing(false)}
        title={t('acct.je.reverseTitle', { code: entry.code })}
        description={t('acct.je.reverseHint')}
        submitLabel={t('acct.je.reverse')}
        busy={reverse.isPending}
        initial={{ date: new Date().toISOString().slice(0, 10), reason: '' }}
        fields={[
          { name: 'date', label: t('acct.je.date'), type: 'date', required: true },
          { name: 'reason', label: t('acct.je.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          reverse.mutate(
            { id: entry.id, date: v.date, reason: v.reason },
            {
              onSuccess: (reversal) => {
                setReversing(false);
                toast.success(t('acct.je.reversedToast', { code: reversal.code }));
                onOpen(reversal.id);
              },
              onError: fail
            }
          )
        }
      />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={t('acct.je.deleteTitle', { code: entry.code })}
        description={t('acct.je.deleteBody')}
        confirmLabel={t('acct.je.delete')}
        tone="danger"
        onConfirm={() =>
          remove.mutate(
            { id: entry.id },
            {
              onSuccess: () => {
                setDeleting(false);
                toast.success(t('acct.je.deletedToast'));
                onClose();
              },
              onError: fail
            }
          )
        }
      />
    </>
  );
}
