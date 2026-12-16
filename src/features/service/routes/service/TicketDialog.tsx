import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  RotateCcwIcon,
  BanIcon,
  MessageSquarePlusIcon,
  ClipboardListIcon,
  PencilIcon,
  CheckIcon,
  StarIcon
} from 'lucide-react';
import type { Ticket, TicketNoteKind } from '../../../../types/backoffice';
import { TicketEditDialog, TicketNoteDialog } from '../../components/TicketForms';
import { ServiceWorkCard } from '../../components/ServiceWorkCard';
import { TicketQuoteCard } from '../../components/TicketQuoteCard';
import { errorText } from '../../../../lib/api/errorText';
import { systemById } from '../../../../config/systems';
import { usePermission } from '../../../../hooks/usePermission';
import { useFormat } from '../../../../lib/format';
import { Badge } from '../../../../components/ui/Badge';
import { Button } from '../../../../components/ui/Button';
import { Dialog } from '../../../../components/ui/Dialog';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { Textarea } from '../../../../components/ui/Input';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useCommand } from '../../../../lib/api/useCommand';
import { serviceRepository } from '../../repository';
import { useClientById, useEmployeeById, useProjectList } from '../../../../hooks/useLookups';
import { ticketReasonSchema } from '../../schemas';
import { useRelatedLinks, confirmsClosure } from './shared';
import { WarrantyBadge, SlaTimer } from './ticketParts';

export function TicketDialog({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const rate = useCommand(serviceRepository.rateTicket);
  const confirm = useCommand(serviceRepository.confirmTicketClosure);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [noteKind, setNoteKind] = useState<TicketNoteKind | null>(null);
  const cancelTicket = useCommand(serviceRepository.cancelTicket);
  const reopenTicket = useCommand(serviceRepository.reopenTicket);
  /** Cancel or reopen: both ask for the reason, which goes into the ticket history. */
  const [reasonFor, setReasonFor] = useState<'cancel' | 'reopen' | null>(null);
  const reasonCommand = reasonFor === 'reopen' ? reopenTicket : cancelTicket;
  const related = useRelatedLinks();
  const projects = useProjectList();
  if (!ticket) return <Dialog open={false} onClose={onClose} title="" />;
  const links = related([
    {
      label: `${t('svc.col.client')}: ${f.l(clientById(ticket.clientId)?.name) || ticket.clientId}`,
      to: `/clients/${encodeURIComponent(ticket.clientId)}`
    },
    ticket.projectId && {
      label: `${t('svcRep.col.project')}: ${projects.find((p) => p.id === ticket.projectId)?.code ?? ticket.projectId}`,
      to: `/projects/${encodeURIComponent(ticket.projectId)}`
    }
  ]);
  const canEdit = can('maintenance', 'edit');
  const settled = ticket.status === 'resolved' || ticket.status === 'closed';
  const visitReason = !canEdit
    ? t('common.noPermission')
    : !ticket.techId
      ? t('svc.notes.notAssigned')
      : ticket.status === 'closed'
        ? t('svc.notes.closed')
        : ticket.techId !== user.id && role !== 'maintenanceManager'
          ? t('svc.notes.techOnly')
          : undefined;
  return (
    <>
      <Dialog
        open
        onClose={onClose}
        size="lg"
        title={<span className="font-mono text-sm">{ticket.code}</span>}
        description={f.l(ticket.subject)}
        footer={
          <>
            {settled ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcwIcon />}
                disabledReason={confirmsClosure(role) ? undefined : t('svc.rules.customerServiceOnly')}
                onClick={() => setReasonFor('reopen')}
              >
                {t('svc.reopen.action')}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                icon={<BanIcon />}
                disabledReason={confirmsClosure(role) ? undefined : t('svc.rules.customerServiceOnly')}
                onClick={() => setReasonFor('cancel')}
              >
                {t('svc.cancel.action')}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<MessageSquarePlusIcon />}
              disabledReason={canEdit ? undefined : t('common.noPermission')}
              onClick={() => setNoteKind('comment')}
            >
              {t('svc.notes.comment')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<ClipboardListIcon />}
              disabledReason={visitReason}
              onClick={() => setNoteKind('visit')}
            >
              {t('svc.notes.visit')}
            </Button>
            <Button
              size="sm"
              icon={<PencilIcon />}
              disabledReason={
                !canEdit ? t('common.noPermission') : settled ? t('svc.ticketEdit.resolvedLocked') : undefined
              }
              onClick={() => setEditing(true)}
            >
              {t('svc.ticketEdit.action')}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status} />
            <StatusBadge status={ticket.priority} />
            <WarrantyBadge ticket={ticket} />
            <SlaTimer ticket={ticket} />
            {ticket.cancellation && <Badge tone="danger">{t('svc.cancel.badge')}</Badge>}
            {(ticket.reopenCount ?? 0) > 0 && (
              <Badge tone="warning">{t('svc.reopen.count', { n: f.number(ticket.reopenCount ?? 0) })}</Badge>
            )}
          </div>
          {ticket.cancellation && (
            <p className="rounded-lg border border-danger/30 bg-danger-soft p-3">
              {t('svc.cancel.badge')} · {f.l(employeeById(ticket.cancellation.by)?.name)} ·{' '}
              {f.date(ticket.cancellation.at)}
              <span className="mt-1 block text-fg">“{ticket.cancellation.reason}”</span>
            </p>
          )}
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-fg-subtle">{t('svc.col.client')}</dt>
              <dd className="font-medium">{f.l(clientById(ticket.clientId)?.name)}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t('materials.col.system')}</dt>
              <dd className="font-medium">{f.l(systemById[ticket.system].label)}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t('svc.col.tech')}</dt>
              <dd className="font-medium">{ticket.techId ? f.l(employeeById(ticket.techId)?.name) : '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t('svc.device.label')}</dt>
              <dd className="font-mono font-medium">{ticket.serial ?? '—'}</dd>
            </div>
          </dl>
          {ticket.description && <p className="whitespace-pre-line text-fg-muted">{f.l(ticket.description)}</p>}
          <TicketQuoteCard key={ticket.id} ticket={ticket} />
          <ServiceWorkCard key={`work-${ticket.id}`} ticket={ticket} />
          {ticket.status === 'resolved' && (
            <div className="space-y-2 rounded-lg border border-warning/30 bg-warning-soft p-3">
              <p className="font-medium">{t('svc.closure.awaiting')}</p>
              {confirmsClosure(role) ? (
                <>
                  <Textarea
                    id="ticket-closure-note"
                    aria-label={t('svc.closure.note')}
                    placeholder={t('svc.closure.notePlaceholder')}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<CheckIcon />}
                    loading={confirm.isPending}
                    disabledReason={note.trim() ? undefined : t('svc.rules.noteRequired')}
                    onClick={() =>
                      confirm.mutate(
                        { id: ticket.id, note },
                        {
                          onSuccess: () => {
                            toast.success(t('svc.closure.closedToast', { code: ticket.code }));
                            setNote('');
                          },
                          onError: (error) => toast.error(errorText(t, error))
                        }
                      )
                    }
                  >
                    {t('svc.closure.confirm')}
                  </Button>
                </>
              ) : (
                <p className="text-xs text-fg-muted">{t('svc.closure.csOnly')}</p>
              )}
            </div>
          )}
          {ticket.closure && (
            <p className="rounded-lg border border-line p-3 text-fg-muted">
              {t('svc.closure.closedBy', {
                name: f.l(employeeById(ticket.closure.confirmedBy)?.name),
                date: f.date(ticket.closure.confirmedAt)
              })}
              <span className="mt-1 block text-fg">“{ticket.closure.customerNote}”</span>
            </p>
          )}
          {ticket.status === 'closed' && !ticket.cancellation && ticket.csat === undefined && (
            <div className="rounded-lg border border-line p-3">
              <p className="mb-2 text-xs text-fg-subtle">{t('svc.csat.ask')}</p>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Button
                    key={n}
                    size="xs"
                    disabledReason={canEdit ? undefined : t('common.noPermission')}
                    aria-label={t('svc.csat.rate', { n: f.number(n) })}
                    icon={<StarIcon />}
                    onClick={() =>
                      rate.mutate(
                        { id: ticket.id, score: n },
                        {
                          onSuccess: () => {
                            toast.success(t('svc.csat.thanks'));
                            onClose();
                          },
                          onError: (error) => toast.error(errorText(t, error))
                        }
                      )
                    }
                  >
                    {f.number(n)}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {ticket.csat !== undefined && (
            <p className="text-fg-muted">
              {t('svc.csat.score')}: ★ {f.number(ticket.csat)}
            </p>
          )}
          {ticket.signature && (
            <img
              src={ticket.signature}
              alt={t('svc.field.signature')}
              className="h-16 rounded border border-line bg-white"
            />
          )}
          <section className="space-y-2 border-t border-line pt-3">
            <h3 className="text-xs font-medium text-fg-subtle">{t('svc.notes.title')}</h3>
            {(ticket.notes ?? []).length === 0 ? (
              <p className="text-xs text-fg-subtle">{t('svc.notes.empty')}</p>
            ) : (
              <ul className="space-y-2">
                {(ticket.notes ?? []).map((n) => (
                  <li key={n.id} className="rounded-lg border border-line p-2.5">
                    <p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
                      <Badge tone={n.kind === 'visit' ? 'info' : 'neutral'}>{t(`svc.notes.kind.${n.kind}`)}</Badge>
                      {t('svc.notes.by', {
                        name: f.l(employeeById(n.authorId)?.name) || n.authorId,
                        time: f.relative(n.time)
                      })}
                    </p>
                    <p className="whitespace-pre-line">{n.text}</p>
                    {n.workDone && (
                      <p className="mt-1 whitespace-pre-line">
                        <span className="text-fg-subtle">{t('svc.notes.workDone')}: </span>
                        {n.workDone}
                      </p>
                    )}
                    {n.partsUsed && (
                      <p className="mt-1">
                        <span className="text-fg-subtle">{t('svc.notes.partsUsed')}: </span>
                        {n.partsUsed}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <ol className="space-y-1.5 border-t border-line pt-3">
            {ticket.history.map((h) => (
              <li key={h.id} className="flex justify-between gap-3">
                <span className="text-fg-muted">{f.l(h.action)}</span>
                <span className="shrink-0 text-xs text-fg-subtle">{f.relative(h.time)}</span>
              </li>
            ))}
          </ol>
          {links.length > 0 && (
            <section className="border-t border-line pt-3">
              <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('records.related')}</h3>
              <ul className="flex flex-wrap gap-2">
                {links.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      onClick={onClose}
                      className="inline-flex items-center rounded-md border border-line px-2 py-1 text-xs text-accent hover:bg-surface-2"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </Dialog>
      <TicketEditDialog ticket={editing ? ticket : null} onClose={() => setEditing(false)} />
      <FormDialog
        key={reasonFor ? `${reasonFor}-${ticket.id}` : 'closed'}
        schema={ticketReasonSchema}
        serverError={reasonCommand.error}
        open={reasonFor !== null}
        onClose={() => setReasonFor(null)}
        title={t(reasonFor === 'reopen' ? 'svc.reopen.title' : 'svc.cancel.title', { code: ticket.code })}
        description={t(reasonFor === 'reopen' ? 'svc.reopen.hint' : 'svc.cancel.hint')}
        submitLabel={t(reasonFor === 'reopen' ? 'svc.reopen.action' : 'svc.cancel.action')}
        submitTone={reasonFor === 'reopen' ? 'primary' : 'danger'}
        busy={reasonCommand.isPending}
        fields={[
          {
            name: 'reason',
            label: t(reasonFor === 'reopen' ? 'svc.reopen.reasonLabel' : 'svc.cancel.reasonLabel'),
            type: 'textarea',
            required: true
          }
        ]}
        onSubmit={(v) =>
          reasonCommand.mutate(
            { id: ticket.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t(reasonFor === 'reopen' ? 'svc.reopen.done' : 'svc.cancel.done'));
                setReasonFor(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <TicketNoteDialog
        ticket={noteKind ? ticket : null}
        kind={noteKind ?? 'comment'}
        onClose={() => setNoteKind(null)}
      />
    </>
  );
}
