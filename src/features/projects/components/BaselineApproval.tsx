import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, PlusIcon, SendIcon, XIcon } from 'lucide-react';
import { z } from 'zod';
import type { BaselineStatus, EarlyProcurement, Project } from '../../../types/operations';
import { usePermission } from '../../../hooks/usePermission';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { minText, optionalText } from '../../../lib/validation';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { projectsRepository } from '../repository';
import { baselineOf } from '../baselineStatus';

const tones: Record<BaselineStatus | EarlyProcurement['status'], Tone> = {
  draft: 'neutral',
  submitted: 'warning',
  pending: 'warning',
  approved: 'success',
  rejected: 'danger'
};

const noteSchema = z.object({ note: optionalText() });
const reasonSchema = z.object({ note: minText(3) });

/** What a decision dialog is for: the baseline, or one early-procurement exception. */
type Deciding = { approve: boolean; exceptionId?: string } | null;

/**
 * PRJ-02: the baseline's approval on the Schedule tab — the planner submits it, the Technical Manager approves it (with
 * a note) or returns it (with a reason) — and the early-procurement exceptions asked before it.
 */
export function BaselineApprovalCard({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const a = baselineOf(p);
  const [submitting, setSubmitting] = useState(false);
  const [deciding, setDeciding] = useState<Deciding>(null);
  const [asking, setAsking] = useState(false);
  const submit = useCommand(projectsRepository.submitBaseline);
  const review = useCommand(projectsRepository.reviewBaseline);
  const reviewEarly = useCommand(projectsRepository.reviewEarlyProcurement);
  const planner =
    mayCall(role, 'projects', 'submitBaseline', false) && (role !== 'projectManager' || p.pmId === user.id);
  const approver = mayCall(role, 'projects', 'reviewBaseline', false);
  const name = (id?: string) =>
    id === 'system' ? t('projects.delay.system') : f.l(employeeById(id ?? '')?.name) || id;
  const failed = (error: unknown) => toast.error(errorText(t, error));
  const done = (close: () => void) => ({
    onSuccess: () => {
      toast.success(t('common.updated'));
      close();
    },
    onError: failed
  });
  const open = p.status !== 'completed';
  const early = p.earlyProcurement ?? [];

  const decide = (note: string) => {
    if (!deciding) return;
    if (deciding.exceptionId)
      reviewEarly.mutate(
        { id: p.id, exceptionId: deciding.exceptionId, approve: deciding.approve, comment: note || undefined },
        done(() => setDeciding(null))
      );
    else
      review.mutate(
        { id: p.id, approve: deciding.approve, comment: note || undefined },
        done(() => setDeciding(null))
      );
  };
  const ownOf = (by?: string) => (by === user.id ? t('projects.baseline.ownSubmission') : undefined);

  return (
    <Card>
      <CardHeader
        title={t('projects.baseline.title')}
        subtitle={t('projects.baseline.hint')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tones[a.status]}>{t(`projects.baseline.status.${a.status}`)}</Badge>
            {planner && open && (a.status === 'draft' || a.status === 'rejected') && (
              <Button size="sm" variant="primary" icon={<SendIcon />} onClick={() => setSubmitting(true)}>
                {t('projects.baseline.submit')}
              </Button>
            )}
            {approver && a.status === 'submitted' && (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<CheckIcon />}
                  disabledReason={ownOf(a.submittedBy)}
                  onClick={() => setDeciding({ approve: true })}
                >
                  {t('projects.baseline.approve')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<XIcon />}
                  disabledReason={ownOf(a.submittedBy)}
                  onClick={() => setDeciding({ approve: false })}
                >
                  {t('projects.baseline.reject')}
                </Button>
              </>
            )}
          </div>
        }
      />
      <div className="space-y-4 px-5 pb-5 text-[13px]">
        {a.history.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium text-fg-muted">{t('projects.baseline.history')}</p>
            <ol className="space-y-1 text-xs text-fg-subtle">
              {a.history.map((h, i) => (
                <li key={`${h.at}-${i}`}>
                  {f.date(h.at)} · {t(`projects.baseline.action.${h.action}`)} · {name(h.by)}
                  {h.note ? ` · ${h.note}` : ''}
                </li>
              ))}
            </ol>
          </div>
        )}

        {a.status !== 'approved' && (
          <div className="border-t border-line pt-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div>
                <p className="font-medium">{t('projects.early.title')}</p>
                <p className="text-xs text-fg-subtle">{t('projects.early.hint')}</p>
              </div>
              {planner && open && p.status !== 'onHold' && (
                <Button size="sm" icon={<PlusIcon />} onClick={() => setAsking(true)}>
                  {t('projects.early.request')}
                </Button>
              )}
            </div>
            {early.length === 0 ? (
              <p className="text-xs text-fg-subtle">{t('projects.early.none')}</p>
            ) : (
              <ul className="divide-y divide-line">
                {early.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
                    <div className="min-w-0 space-y-0.5">
                      <p>{e.reason}</p>
                      <p className="text-xs text-fg-subtle">
                        {e.items.map((i) => `${i.model} × ${f.number(i.qty)}`).join(f.isRtl ? '، ' : ', ')}
                        {e.limit !== undefined ? ` · ${f.money(e.limit)}` : ''}
                      </p>
                      <p className="text-xs text-fg-subtle">
                        {name(e.requestedBy)} · {f.date(e.requestedAt)}
                        {e.note ? ` · ${e.note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={tones[e.status]}>{t(`projects.early.status.${e.status}`)}</Badge>
                      {approver && e.status === 'pending' && (
                        <>
                          <Button
                            size="xs"
                            variant="primary"
                            icon={<CheckIcon />}
                            disabledReason={ownOf(e.requestedBy)}
                            onClick={() => setDeciding({ approve: true, exceptionId: e.id })}
                          >
                            {t('projects.early.approve')}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            icon={<XIcon />}
                            disabledReason={ownOf(e.requestedBy)}
                            onClick={() => setDeciding({ approve: false, exceptionId: e.id })}
                          >
                            {t('projects.early.reject')}
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <FormDialog
        schema={noteSchema}
        serverError={submit.error}
        open={submitting}
        onClose={() => setSubmitting(false)}
        title={t('projects.baseline.submit')}
        description={t('projects.baseline.hint')}
        submitLabel={t('projects.baseline.submit')}
        busy={submit.isPending}
        fields={[{ name: 'note', label: t('projects.baseline.submitNote'), type: 'textarea', full: true }]}
        onSubmit={(v) =>
          submit.mutate(
            { id: p.id, note: v.note || undefined },
            done(() => setSubmitting(false))
          )
        }
      />
      <FormDialog
        schema={deciding?.approve ? noteSchema : reasonSchema}
        serverError={deciding?.exceptionId ? reviewEarly.error : review.error}
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={
          deciding?.exceptionId
            ? t(deciding.approve ? 'projects.early.approve' : 'projects.early.reject')
            : t(deciding?.approve ? 'projects.baseline.approve' : 'projects.baseline.reject')
        }
        submitLabel={t(deciding?.approve ? 'approvals.approve' : 'approvals.reject')}
        submitTone={deciding?.approve ? 'primary' : 'danger'}
        busy={review.isPending || reviewEarly.isPending}
        fields={[
          {
            name: 'note',
            label: t(deciding?.approve ? 'projects.baseline.decisionNote' : 'projects.baseline.rejectReason'),
            type: 'textarea',
            required: !deciding?.approve,
            full: true
          }
        ]}
        onSubmit={(v) => decide(v.note)}
      />
      {asking && <EarlyProcurementDialog p={p} onClose={() => setAsking(false)} />}
    </Card>
  );
}

/** The items (from the BOQ), quantities, an optional value limit and the reason. */
function EarlyProcurementDialog({ p, onClose }: { p: Project; onClose: () => void }) {
  const { t } = useTranslation();
  const ask = useCommand(projectsRepository.requestEarlyProcurement);
  const models = [...new Set(p.boqItems.map((i) => i.model))];
  const [reason, setReason] = useState('');
  const [limit, setLimit] = useState('');
  const [rows, setRows] = useState<{ model: string; qty: string }[]>([{ model: models[0] ?? '', qty: '1' }]);
  const set = (k: number, patch: Partial<{ model: string; qty: string }>) =>
    setRows((list) => list.map((r, i) => (i === k ? { ...r, ...patch } : r)));
  const items = rows
    .filter((r) => r.model && Number.isInteger(Number(r.qty)) && Number(r.qty) >= 1)
    .map((r) => ({ model: r.model, qty: Number(r.qty) }));
  const ready = reason.trim().length >= 3 && items.length === rows.length && items.length > 0;
  const save = () =>
    ask.mutate(
      { id: p.id, reason: reason.trim(), items, ...(Number(limit) > 0 ? { limit: Number(limit) } : {}) },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          onClose();
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('projects.early.request')}
      description={t('projects.early.hint')}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="primary" loading={ask.isPending} disabled={!ready} onClick={save}>
            {t('projects.early.request')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t('projects.early.reason')} htmlFor="early-reason" required>
          <Textarea id="early-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <p className="text-xs font-medium text-fg-muted">{t('projects.early.items')}</p>
        {rows.map((r, k) => (
          <div key={k} className="grid grid-cols-[1fr_7rem] gap-2">
            <Select
              aria-label={t('projects.early.item')}
              value={r.model}
              onChange={(e) => set(k, { model: e.target.value })}
            >
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
            <Input
              aria-label={t('projects.early.qty')}
              inputMode="numeric"
              value={r.qty}
              onChange={(e) => set(k, { qty: e.target.value })}
            />
          </div>
        ))}
        <Button
          size="xs"
          variant="ghost"
          icon={<PlusIcon />}
          onClick={() => setRows((list) => [...list, { model: models[0] ?? '', qty: '1' }])}
        >
          {t('projects.early.addItem')}
        </Button>
        <Field label={t('projects.early.limit')} htmlFor="early-limit">
          <Input id="early-limit" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
