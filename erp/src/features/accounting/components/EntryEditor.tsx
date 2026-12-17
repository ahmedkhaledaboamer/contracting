import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import type { JournalEntry } from '../../../types/accounting';
import { useProjectList } from '../../../hooks/useLookups';
import { useFixedList } from '../../../hooks/useFixedLists';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText as apiErrorText } from '../../../lib/api/errorText';
import { errorText } from '../../../lib/validation';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Input, Select } from '../../../components/ui/Input';
import { cn } from '../../../lib/cn';
import { accountingRepository } from '../repository';
import { entryFormSchema, type EntryFormValues } from '../schemas';
import { useAccounts } from '../api';
import { useAed } from './booksFormat';

type FormLine = EntryFormValues['lines'][number];
const blankLine = (): FormLine => ({ accountId: '', projectId: '', costCentre: '', debit: '', credit: '', memo: '' });
const text = (n: number) => (n ? String(n) : '');

/** Creates or edits a draft journal entry, with an optional post in the same step. */
export function EntryEditor({
  open,
  entry,
  onClose,
  onSaved
}: {
  open: boolean;
  entry?: JournalEntry;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const accounts = useAccounts();
  const projects = useProjectList();
  const centres = useFixedList('costCentres').filter((c) => c.active);
  const create = useCommand(accountingRepository.createEntry);
  const update = useCommand(accountingRepository.updateEntry);
  const post = useCommand(accountingRepository.postEntry);
  const [values, setValues] = useState<EntryFormValues>(() => ({
    date: entry?.date ?? new Date().toISOString().slice(0, 10),
    reference: entry?.reference ?? '',
    memo: entry?.memo ?? '',
    lines: entry
      ? entry.lines.map((l) => ({
          accountId: l.accountId,
          projectId: l.projectId ?? '',
          costCentre: l.costCentre ?? '',
          debit: text(l.debit),
          credit: text(l.credit),
          memo: l.memo ?? ''
        }))
      : [blankLine(), blankLine()]
  }));
  const [attachments, setAttachments] = useState<string[]>(entry?.attachments ?? []);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const postable = (accounts.data ?? []).filter(
    (a) => !a.isHeader && (a.active || values.lines.some((l) => l.accountId === a.id))
  );

  const parsed = entryFormSchema.safeParse(values);
  const issues = parsed.success ? [] : parsed.error.issues;
  const issueAt = (path: (string | number)[]) =>
    issues.find((i) => path.every((p, k) => i.path[k] === p) && i.path.length <= path.length + 1)?.message;
  const num = (v: string) => Number(v.replace(/,/g, '')) || 0;
  const debit = values.lines.reduce((s, l) => s + num(l.debit), 0);
  const credit = values.lines.reduce((s, l) => s + num(l.credit), 0);
  const diff = Math.round((debit - credit) * 100) / 100;
  const busy = create.isPending || update.isPending || post.isPending;

  const setLine = (i: number, patch: Partial<FormLine>) =>
    setValues((v) => ({ ...v, lines: v.lines.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));

  const save = async (andPost: boolean) => {
    setSubmitted(true);
    setError('');
    if (!parsed.success) return;
    if (andPost && diff !== 0) {
      setError('acct.err.unbalanced');
      return;
    }
    const input = {
      date: parsed.data.date,
      reference: parsed.data.reference,
      memo: parsed.data.memo,
      attachments,
      lines: parsed.data.lines.map((l) => ({
        ...l,
        projectId: l.projectId || undefined,
        costCentre: l.costCentre || undefined,
        memo: l.memo || undefined
      }))
    };
    try {
      const saved = entry ? await update.mutateAsync({ id: entry.id, ...input }) : await create.mutateAsync(input);
      if (andPost) {
        await post.mutateAsync({ id: saved.id });
        toast.success(t('acct.je.postedToast', { code: saved.code }));
      } else toast.success(t('acct.je.saved', { code: saved.code }));
      onSaved(saved.id);
    } catch (e) {
      setError('');
      toast.error(apiErrorText(t, e));
    }
  };

  const show = (message?: string) => (submitted && message ? errorText(t, message) : undefined);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={entry ? `${t('acct.je.edit')} · ${entry.code}` : t('acct.je.new')}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="secondary" loading={busy && !post.isPending} onClick={() => void save(false)}>
            {t('acct.je.saveDraft')}
          </Button>
          <Button size="sm" variant="primary" loading={post.isPending} onClick={() => void save(true)}>
            {t('acct.je.saveAndPost')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('acct.je.date')} htmlFor="je-date" required error={show(issueAt(['date']))}>
            <Input
              id="je-date"
              type="date"
              value={values.date}
              onChange={(e) => setValues({ ...values, date: e.target.value })}
            />
          </Field>
          <Field label={t('acct.je.reference')} htmlFor="je-ref" required error={show(issueAt(['reference']))}>
            <Input
              id="je-ref"
              value={values.reference}
              onChange={(e) => setValues({ ...values, reference: e.target.value })}
            />
          </Field>
          <Field label={t('acct.je.memo')} htmlFor="je-memo" required error={show(issueAt(['memo']))}>
            <Input id="je-memo" value={values.memo} onChange={(e) => setValues({ ...values, memo: e.target.value })} />
          </Field>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead className="bg-surface-2 text-xs text-fg-subtle">
              <tr>
                <th className="px-2 py-2 text-start font-medium">{t('acct.account')}</th>
                <th className="px-2 py-2 text-start font-medium">{t('acct.project')}</th>
                <th className="px-2 py-2 text-start font-medium">{t('acct.costCentre')}</th>
                <th className="px-2 py-2 text-start font-medium">{t('acct.je.lineMemo')}</th>
                <th className="w-32 px-2 py-2 text-end font-medium">{t('acct.debit')}</th>
                <th className="w-32 px-2 py-2 text-end font-medium">{t('acct.credit')}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {values.lines.map((line, i) => {
                const lineError = show(
                  issueAt(['lines', i]) ??
                    issueAt(['lines', i, 'accountId']) ??
                    issueAt(['lines', i, 'debit']) ??
                    issueAt(['lines', i, 'credit'])
                );
                return (
                  <tr key={i} className={cn(lineError && 'bg-danger-soft/40')}>
                    <td className="px-2 py-1.5 align-top">
                      <Select
                        aria-label={t('acct.account')}
                        value={line.accountId}
                        onChange={(e) => setLine(i, { accountId: e.target.value })}
                        className="h-8 w-full text-[13px]"
                      >
                        <option value="">{t('acct.je.pickAccount')}</option>
                        {postable.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {f.l(a.name)}
                          </option>
                        ))}
                      </Select>
                      {lineError && <p className="mt-1 text-xs text-danger">{lineError}</p>}
                    </td>
                    <td className="px-2 py-1.5 align-top">
                      <Select
                        aria-label={t('acct.project')}
                        value={line.projectId}
                        onChange={(e) => setLine(i, { projectId: e.target.value })}
                        className="h-8 w-full text-[13px]"
                      >
                        <option value="">{t('acct.je.noProject')}</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-2 py-1.5 align-top">
                      <Select
                        aria-label={t('acct.costCentre')}
                        value={line.costCentre}
                        onChange={(e) => setLine(i, { costCentre: e.target.value })}
                        className="h-8 w-full text-[13px]"
                      >
                        <option value="">{t('acct.je.noCostCentre')}</option>
                        {centres.map((c) => (
                          <option key={c.id} value={c.id}>
                            {f.l(c.label)}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-2 py-1.5 align-top">
                      <Input
                        aria-label={t('acct.je.lineMemo')}
                        value={line.memo}
                        onChange={(e) => setLine(i, { memo: e.target.value })}
                        className="h-8"
                      />
                    </td>
                    <td className="px-2 py-1.5 align-top">
                      <Input
                        aria-label={t('acct.debit')}
                        inputMode="decimal"
                        value={line.debit}
                        onChange={(e) => setLine(i, { debit: e.target.value })}
                        className="h-8 text-end tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-1.5 align-top">
                      <Input
                        aria-label={t('acct.credit')}
                        inputMode="decimal"
                        value={line.credit}
                        onChange={(e) => setLine(i, { credit: e.target.value })}
                        className="h-8 text-end tabular-nums"
                      />
                    </td>
                    <td className="px-1 py-1.5 align-top">
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={t('acct.je.removeLine')}
                        disabled={values.lines.length <= 2}
                        icon={<Trash2Icon />}
                        onClick={() => setValues((v) => ({ ...v, lines: v.lines.filter((_, k) => k !== i) }))}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-line text-[13px] font-semibold">
              <tr>
                <td className="px-2 py-2" colSpan={3}>
                  <Button
                    size="xs"
                    variant="ghost"
                    icon={<PlusIcon />}
                    onClick={() => setValues((v) => ({ ...v, lines: [...v.lines, blankLine()] }))}
                  >
                    {t('acct.je.addLine')}
                  </Button>
                </td>
                <td className="px-2 py-2 text-end tabular-nums">{aed(debit)}</td>
                <td className="px-2 py-2 text-end tabular-nums">{aed(credit)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className={cn('text-sm font-medium', diff === 0 ? 'text-success' : 'text-warning')} role="status">
          {diff === 0 ? t('acct.balanced') : `${t('acct.notBalanced')} · ${t('acct.difference')} ${aed(diff)}`}
        </p>
        {(error || (submitted && issueAt(['lines']))) && (
          <p className="text-sm text-danger" role="alert">
            {errorText(t, error || issueAt(['lines']))}
          </p>
        )}
        <Field label={t('acct.je.attachments')} htmlFor="je-files" hint={t('acct.je.attachHint')}>
          <Input
            id="je-files"
            type="file"
            multiple
            onChange={(e) =>
              setAttachments([...attachments, ...Array.from(e.target.files ?? []).map((file) => file.name)])
            }
          />
        </Field>
        {attachments.length > 0 && <p className="text-xs text-fg-muted">{attachments.join(', ')}</p>}
      </div>
    </Dialog>
  );
}
