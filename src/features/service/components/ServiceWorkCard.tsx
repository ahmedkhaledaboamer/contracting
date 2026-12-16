import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type { PreventiveVisit, ServiceCost, ServicePartsRequest, Ticket } from '../../../types/backoffice';
import { systems } from '../../../config/systems';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useServiceCosts, useServiceParts } from '../../backoffice/api';
import { localToday } from '../amcTerms';
import { serviceRepository } from '../repository';
import { serviceCostSchema, ticketReasonSchema } from '../schemas';

type Job = { ticket: Ticket; visit?: undefined } | { ticket?: undefined; visit: PreventiveVisit };

/** SRV-01: the parts asked for on a ticket or a visit, and what it cost in labour and transport. */
export function ServiceWorkCard({ ticket, visit }: Job) {
  const { t } = useTranslation();
  const { role, user } = usePermission();
  const may = (op: string) => mayCall(role, 'service', op, false);
  const seesParts = mayCall(role, 'service', 'listParts', true);
  const seesCosts = mayCall(role, 'service', 'listCosts', true);
  const parts = useServiceParts({ enabled: seesParts });
  const costs = useServiceCosts({ enabled: seesCosts });
  const [asking, setAsking] = useState(false);
  const [spending, setSpending] = useState(false);
  const add = useCommand(serviceRepository.addCost);
  const job = ticket ? { ticketId: ticket.id } : { visitId: visit.id };
  const mine = (x: { ticketId?: string; visitId?: string }) =>
    ticket ? x.ticketId === ticket.id : x.visitId === visit.id;
  if (!seesParts && !seesCosts) return null;
  const requests = (parts.data ?? []).filter(mine);
  const entries = (costs.data?.entries ?? []).filter(mine);
  const open = ticket ? ticket.status !== 'resolved' && ticket.status !== 'closed' : visit.status !== 'done';
  const onIt = role === 'maintenanceManager' || (ticket ? ticket.techId : visit.engineerId) === user.id;
  return (
    <section className="space-y-3 rounded-lg border border-line p-3 text-[13px]">
      {seesParts && (
        <div className="space-y-2">
          <p className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{t('svc.parts.title')}</span>
            {open && may('requestParts') && (
              <Button
                size="xs"
                icon={<PlusIcon />}
                disabledReason={onIt ? undefined : t('svc.parts.err.engineer')}
                onClick={() => setAsking(true)}
              >
                {t('svc.parts.request')}
              </Button>
            )}
          </p>
          {requests.length === 0 && <p className="text-xs text-fg-muted">{t('svc.parts.none')}</p>}
          {requests.map((r) => (
            <PartsRequestView key={r.id} request={r} onIt={onIt} />
          ))}
        </div>
      )}
      {seesCosts && (
        <div className="space-y-2 border-t border-line pt-3">
          <p className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{t('svc.costs.title')}</span>
            {may('addCost') && (
              <Button size="xs" icon={<PlusIcon />} onClick={() => setSpending(true)}>
                {t('svc.costs.add')}
              </Button>
            )}
          </p>
          {entries.length === 0 && <p className="text-xs text-fg-muted">{t('svc.costs.none')}</p>}
          <CostEntries entries={entries} canRemove={may('removeCost')} />
        </div>
      )}
      {asking && <PartsDialog job={job} system={ticket?.system} onClose={() => setAsking(false)} />}
      <FormDialog
        open={spending}
        onClose={() => setSpending(false)}
        schema={serviceCostSchema}
        serverError={add.error}
        busy={add.isPending}
        title={t('svc.costs.add')}
        submitLabel={t('common.add')}
        initial={{ kind: 'labor' }}
        fields={[
          {
            name: 'kind',
            label: t('svc.quote.kind'),
            type: 'select',
            required: true,
            options: (['labor', 'transport'] as const).map((v) => ({ value: v, label: t(`svc.costs.${v}`) }))
          },
          { name: 'amount', label: t('svc.costs.amount'), type: 'amount', required: true },
          { name: 'description', label: t('svc.quote.description'), required: true, full: true }
        ]}
        onSubmit={(v) =>
          add.mutate(
            { ...job, ...v },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setSpending(false);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
    </section>
  );
}

function CostEntries({ entries, canRemove }: { entries: ServiceCost[]; canRemove: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const remove = useCommand(serviceRepository.removeCost);
  if (entries.length === 0) return null;
  return (
    <ul className="divide-y divide-line">
      {entries.map((c) => (
        <li key={c.id} className="flex items-center justify-between gap-3 py-1">
          <span>
            <span className="text-fg-subtle">{t(`svc.costs.${c.kind}`)}: </span>
            {c.description} <span className="text-xs text-fg-subtle">{f.date(c.at)}</span>
          </span>
          <span className="flex items-center gap-1 tabular-nums">
            {f.money(c.amount)}
            {canRemove && (
              <Button
                size="iconSm"
                variant="ghost"
                aria-label={t('common.remove')}
                loading={remove.isPending}
                onClick={() => remove.mutate({ id: c.id }, { onError: (e) => toast.error(errorText(t, e)) })}
              >
                <Trash2Icon />
              </Button>
            )}
          </span>
        </li>
      ))}
      <li className="flex justify-between gap-3 py-1 font-medium">
        <span>{t('common.total')}</span>
        <span className="tabular-nums">{f.money(entries.reduce((s, c) => s + c.amount, 0))}</span>
      </li>
    </ul>
  );
}

/** One request: its lines, the decision, and the parts the store handed over for the engineer to confirm. */
function PartsRequestView({ request: r, onIt }: { request: ServicePartsRequest; onIt: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const decide = useCommand(serviceRepository.decideParts);
  const [rejecting, setRejecting] = useState(false);
  const [receiving, setReceiving] = useState<ServicePartsRequest['issues'][number] | null>(null);
  const may = (op: string) => mayCall(role, 'service', op, false);
  const own = r.requestedBy === user.id ? t('proc.rules.ownRequest') : undefined;
  const done = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      setRejecting(false);
    },
    onError: (e: unknown) => toast.error(errorText(t, e))
  };
  return (
    <div className="space-y-2 rounded-lg border border-line p-2">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <span className="font-mono text-xs">{r.code}</span>{' '}
          <span className="text-xs text-fg-subtle">
            {f.l(employeeById(r.requestedBy)?.name)} · {f.date(r.neededBy)}
          </span>
        </span>
        <StatusBadge status={r.status} />
      </p>
      <ul>
        {r.lines.map((l) => (
          <li key={l.model} className="flex justify-between gap-3">
            <span>
              {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
            </span>
            <span className="tabular-nums">{f.number(l.qty)}</span>
          </li>
        ))}
      </ul>
      {(r.note || r.decisionNote) && (
        <p className="text-xs text-fg-muted">{[r.note, r.decisionNote].filter(Boolean).join(' · ')}</p>
      )}
      {r.status === 'pending' && may('decideParts') && (
        <div className="flex gap-2">
          <Button
            size="xs"
            variant="primary"
            loading={decide.isPending}
            disabledReason={own}
            onClick={() => decide.mutate({ id: r.id, approve: true }, done)}
          >
            {t('approvals.approve')}
          </Button>
          <Button size="xs" disabledReason={own} onClick={() => setRejecting(true)}>
            {t('approvals.reject')}
          </Button>
        </div>
      )}
      {r.issues.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-xs">
          <span>
            {t('svc.parts.issued')} <span className="font-mono">{a.code}</span> · {f.date(a.date)}
            {a.lines.map((l) => (
              <span key={l.model} className="block">
                {f.l(l.name)} × {f.number(l.qty)}
              </span>
            ))}
            {a.cost !== undefined && <span className="block font-medium">{f.money(a.cost)}</span>}
          </span>
          {a.confirmed ? (
            <span className="text-success">{t('svc.parts.confirmed')}</span>
          ) : (
            may('confirmParts') && (
              <Button
                size="xs"
                disabledReason={onIt ? undefined : t('svc.parts.err.engineer')}
                onClick={() => setReceiving(a)}
              >
                {t('svc.parts.confirm')}
              </Button>
            )
          )}
        </div>
      ))}
      {rejecting && (
        <FormDialog
          open
          onClose={() => setRejecting(false)}
          schema={ticketReasonSchema}
          serverError={decide.error}
          busy={decide.isPending}
          title={`${t('approvals.reject')} · ${r.code}`}
          submitLabel={t('approvals.reject')}
          submitTone="danger"
          fields={[
            { name: 'reason', label: t('svc.report.reasonLabel'), type: 'textarea', required: true, full: true }
          ]}
          onSubmit={(v) => decide.mutate({ id: r.id, approve: false, reason: v.reason }, done)}
        />
      )}
      {receiving && <ReceiveDialog issue={receiving} onClose={() => setReceiving(null)} />}
    </div>
  );
}

function ReceiveDialog({ issue, onClose }: { issue: ServicePartsRequest['issues'][number]; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const confirm = useCommand(serviceRepository.confirmParts);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const lines = issue.lines.map((l) => ({ ...l, got: qty[l.model] === undefined ? l.qty : Number(qty[l.model]) || 0 }));
  const short = lines.some((l) => l.got < l.qty);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('svc.parts.confirm')}
      description={issue.code}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={confirm.isPending}
          disabledReason={short && note.trim().length < 3 ? t('proc.issue.err.note') : undefined}
          onClick={() =>
            confirm.mutate(
              {
                id: issue.id,
                lines: lines.map((l) => ({ model: l.model, qty: l.got })),
                note: note.trim() || undefined
              },
              {
                onSuccess: () => {
                  toast.success(t('common.updated'));
                  onClose();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('common.confirm')}
        </Button>
      }
    >
      <div className="space-y-3 text-[13px]">
        {lines.map((l) => (
          <div key={l.model} className="flex items-center justify-between gap-3">
            <span>
              {f.l(l.name)} <span className="text-xs text-fg-subtle">/ {f.number(l.qty)}</span>
            </span>
            <NumberInput
              className="w-24"
              aria-label={f.l(l.name)}
              value={qty[l.model] ?? String(l.qty)}
              onChange={(v) => setQty((q) => ({ ...q, [l.model]: v }))}
            />
          </div>
        ))}
        <Field label={t('stk.site.note')} htmlFor="parts-note">
          <Textarea id="parts-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

function PartsDialog({
  job,
  system = 'finishes',
  onClose
}: {
  job: { ticketId?: string; visitId?: string };
  system?: SystemId;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const ask = useCommand(serviceRepository.requestParts);
  const blank = { system, name: '', model: '', qty: '1' };
  const [lines, setLines] = useState([blank]);
  const [neededBy, setNeededBy] = useState(localToday());
  const [note, setNote] = useState('');
  const set = (at: number, patch: Partial<typeof blank>) =>
    setLines((list) => list.map((l, i) => (i === at ? { ...l, ...patch } : l)));
  const missing = !neededBy || lines.some((l) => !l.name.trim() || !l.model.trim() || !(Number(l.qty) >= 1));
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('svc.parts.request')}
      description={t('svc.parts.hint')}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={ask.isPending}
          disabledReason={missing ? t('svc.parts.incomplete') : undefined}
          onClick={() =>
            ask.mutate(
              {
                ...job,
                neededBy: new Date(neededBy).toISOString(),
                note: note.trim() || undefined,
                lines: lines.map((l) => ({ ...l, qty: Number(l.qty) }))
              },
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
          <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-12">
            <Input
              className="sm:col-span-4"
              aria-label={t('svc.report.material')}
              placeholder={t('svc.report.material')}
              value={l.name}
              onChange={(e) => set(i, { name: e.target.value })}
            />
            <Input
              className="sm:col-span-3"
              dir="ltr"
              aria-label={t('materials.col.model')}
              placeholder={t('materials.col.model')}
              value={l.model}
              onChange={(e) => set(i, { model: e.target.value })}
            />
            <Select
              className="sm:col-span-2"
              aria-label={t('materials.col.system')}
              value={l.system}
              onChange={(e) => set(i, { system: e.target.value as SystemId })}
            >
              {systems.map((s) => (
                <option key={s.id} value={s.id}>
                  {f.l(s.label)}
                </option>
              ))}
            </Select>
            <NumberInput
              className="sm:col-span-2"
              aria-label={t('svc.report.qty')}
              value={l.qty}
              onChange={(v) => set(i, { qty: v })}
            />
            <Button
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
        <Button size="sm" icon={<PlusIcon />} onClick={() => setLines((list) => [...list, blank])}>
          {t('svc.quote.addLine')}
        </Button>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('tech.mr.neededBy')} htmlFor="parts-needed" required>
            <Input id="parts-needed" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
          </Field>
          <Field label={t('stk.mr.note')} htmlFor="parts-why">
            <Input id="parts-why" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </div>
    </Dialog>
  );
}
