import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import type { Ticket, TicketQuoteLine } from '../../../types/backoffice';
import { AmountInput } from '../../../components/ui/AmountInput';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Input, Select } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { serviceRepository } from '../repository';
import { quoteAnswerSchema, ticketReasonSchema } from '../schemas';
import { quoteBlocker } from '../visitRules';

const kinds = ['labor', 'part', 'transport'] as const;
const tones = {
  pendingApproval: 'warning',
  approved: 'info',
  returned: 'danger',
  accepted: 'success',
  refused: 'danger',
  waived: 'neutral'
} as const;
const blank: TicketQuoteLine = { kind: 'labor', description: '', qty: 1, unitPrice: 0, unitCost: 0 };

/** SRV-01: the price of work nothing covers: prepared, approved by the GM or CEO, then answered by the customer. */
export function TicketQuoteCard({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<'return' | 'answer' | 'waive' | null>(null);
  const decide = useCommand(serviceRepository.decideTicketQuote);
  const answer = useCommand(serviceRepository.answerTicketQuote);
  const waive = useCommand(serviceRepository.waiveTicketQuote);
  const may = (op: string) => mayCall(role, 'service', op, false);
  const q = ticket.quote;
  const open = ticket.status !== 'resolved' && ticket.status !== 'closed';
  const needed = quoteBlocker(ticket) !== undefined;
  if (!q && (!open || (!needed && !may('setTicketQuote')))) return null;
  const finished = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      setAsking(null);
    },
    onError: (e: unknown) => toast.error(errorText(t, e))
  };
  const editable = open && may('setTicketQuote') && q?.status !== 'accepted';
  return (
    <section className="space-y-2 rounded-lg border border-line p-3">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{t('svc.quote.title')}</span>
        {q && <Badge tone={tones[q.status]}>{t(`svc.quote.status.${q.status}`)}</Badge>}
      </p>
      {!q && <p className="text-xs text-fg-muted">{t(needed ? 'svc.quote.needed' : 'svc.quote.optional')}</p>}
      {q && q.lines.length > 0 && (
        <ul className="divide-y divide-line">
          {q.lines.map((l, i) => (
            <li key={i} className="flex justify-between gap-3 py-1">
              <span>
                <span className="text-fg-subtle">{t(`svc.quote.kinds.${l.kind}`)}: </span>
                {l.description} × {f.number(l.qty)}
              </span>
              {l.unitPrice > 0 && <span className="tabular-nums">{f.money(l.qty * l.unitPrice)}</span>}
            </li>
          ))}
        </ul>
      )}
      {q && q.total > 0 && (
        <p className="flex flex-wrap justify-between gap-2 font-medium">
          <span>{t('svc.quote.total')}</span>
          <span className="tabular-nums">{f.money(q.total)}</span>
        </p>
      )}
      {q && q.cost > 0 && (
        <p className="flex flex-wrap justify-between gap-2 text-xs text-fg-subtle">
          <span>{t('svc.quote.margin')}</span>
          <span className="tabular-nums">{f.money(q.net - q.cost)}</span>
        </p>
      )}
      {q?.note && <p className="text-xs text-fg-muted">“{q.note}”</p>}
      <div className="flex flex-wrap gap-2">
        {editable && (
          <Button size="xs" onClick={() => setEditing(true)}>
            {t(q ? 'svc.quote.edit' : 'svc.quote.prepare')}
          </Button>
        )}
        {open && q?.status === 'pendingApproval' && may('decideTicketQuote') && (
          <>
            <Button
              size="xs"
              variant="primary"
              loading={decide.isPending}
              disabledReason={q.by === user.id ? t('svc.quote.own') : undefined}
              onClick={() => decide.mutate({ id: ticket.id, approve: true }, finished)}
            >
              {t('svc.report.approve')}
            </Button>
            <Button
              size="xs"
              disabledReason={q.by === user.id ? t('svc.quote.own') : undefined}
              onClick={() => setAsking('return')}
            >
              {t('svc.report.return')}
            </Button>
          </>
        )}
        {open && q?.status === 'approved' && may('answerTicketQuote') && (
          <Button size="xs" variant="primary" onClick={() => setAsking('answer')}>
            {t('svc.quote.answer')}
          </Button>
        )}
        {needed && open && may('waiveTicketQuote') && (
          <Button size="xs" variant="ghost" onClick={() => setAsking('waive')}>
            {t('svc.quote.waive')}
          </Button>
        )}
      </div>
      {editing && <QuoteEditor ticket={ticket} onClose={() => setEditing(false)} />}
      {asking === 'answer' && (
        <FormDialog
          open
          onClose={() => setAsking(null)}
          schema={quoteAnswerSchema}
          serverError={answer.error}
          busy={answer.isPending}
          title={t('svc.quote.answer')}
          description={t('svc.quote.answerHint')}
          submitLabel={t('common.save')}
          initial={{ answer: 'accepted', note: '' }}
          fields={[
            {
              name: 'answer',
              label: t('svc.quote.answerLabel'),
              type: 'select',
              required: true,
              full: true,
              options: ['accepted', 'refused'].map((v) => ({ value: v, label: t(`svc.quote.status.${v}`) }))
            },
            { name: 'note', label: t('svc.quote.how'), type: 'textarea', required: true, full: true }
          ]}
          onSubmit={(v) => answer.mutate({ id: ticket.id, accepted: v.answer === 'accepted', note: v.note }, finished)}
        />
      )}
      {(asking === 'return' || asking === 'waive') && (
        <FormDialog
          open
          onClose={() => setAsking(null)}
          schema={ticketReasonSchema}
          serverError={asking === 'waive' ? waive.error : decide.error}
          busy={waive.isPending || decide.isPending}
          title={t(asking === 'waive' ? 'svc.quote.waive' : 'svc.report.return')}
          submitLabel={t(asking === 'waive' ? 'svc.quote.waive' : 'svc.report.return')}
          fields={[
            { name: 'reason', label: t('svc.report.reasonLabel'), type: 'textarea', required: true, full: true }
          ]}
          onSubmit={(v) =>
            asking === 'waive'
              ? waive.mutate({ id: ticket.id, reason: v.reason }, finished)
              : decide.mutate({ id: ticket.id, approve: false, reason: v.reason }, finished)
          }
        />
      )}
    </section>
  );
}

function QuoteEditor({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(serviceRepository.setTicketQuote);
  const [lines, setLines] = useState<TicketQuoteLine[]>(ticket.quote?.lines.length ? ticket.quote.lines : [blank]);
  const set = (at: number, patch: Partial<TicketQuoteLine>) =>
    setLines((list) => list.map((l, i) => (i === at ? { ...l, ...patch } : l)));
  const net = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const missing =
    lines.some((l) => !l.description.trim() || !(l.qty > 0)) || !(net > 0) ? t('svc.quote.empty') : undefined;
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('svc.quote.title')}
      description={t('svc.quote.hint')}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={save.isPending}
          disabledReason={missing}
          onClick={() =>
            save.mutate(
              { id: ticket.id, lines },
              {
                onSuccess: () => {
                  toast.success(t('svc.quote.sent'));
                  onClose();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('svc.quote.send')}
        </Button>
      }
    >
      <div className="space-y-3">
        {lines.map((l, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-6">
            <Select
              className="sm:col-span-2"
              aria-label={t('svc.quote.kind')}
              value={l.kind}
              onChange={(e) => set(i, { kind: e.target.value as TicketQuoteLine['kind'] })}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(`svc.quote.kinds.${k}`)}
                </option>
              ))}
            </Select>
            <Input
              className="sm:col-span-4"
              aria-label={t('svc.quote.description')}
              placeholder={t('svc.quote.description')}
              value={l.description}
              onChange={(e) => set(i, { description: e.target.value })}
            />
            <label className="text-xs text-fg-subtle">
              {t('svc.report.qty')}
              <NumberInput decimals={2} value={String(l.qty)} onChange={(v) => set(i, { qty: Number(v) || 0 })} />
            </label>
            <label className="text-xs text-fg-subtle sm:col-span-2">
              {t('svc.quote.price')}
              <AmountInput
                value={l.unitPrice ? String(l.unitPrice) : ''}
                onChange={(v) => set(i, { unitPrice: Number(v) || 0 })}
              />
            </label>
            <label className="text-xs text-fg-subtle sm:col-span-2">
              {t('svc.quote.cost')}
              <AmountInput
                value={l.unitCost ? String(l.unitCost) : ''}
                onChange={(v) => set(i, { unitCost: Number(v) || 0 })}
              />
            </label>
            <Button
              className="self-end justify-self-end"
              size="iconSm"
              variant="ghost"
              aria-label={t('common.remove')}
              disabled={lines.length === 1}
              onClick={() => setLines((list) => list.filter((_, k) => k !== i))}
            >
              <Trash2Icon />
            </Button>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3">
          <Button size="sm" icon={<PlusIcon />} onClick={() => setLines((list) => [...list, blank])}>
            {t('svc.quote.addLine')}
          </Button>
          <span className="text-[13px] tabular-nums">
            {t('svc.quote.net')}: {f.money(net)}
          </span>
        </div>
      </div>
    </Dialog>
  );
}
