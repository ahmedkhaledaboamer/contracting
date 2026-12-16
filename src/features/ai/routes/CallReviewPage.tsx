import { useEffect, useMemo, useState } from 'react';
import { CheckIcon, PhoneCallIcon, SparklesIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { usePermission } from '../../../hooks/usePermission';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { mayCall } from '../../../lib/accessPolicy';
import { Link } from '@tanstack/react-router';
import { useClientList, useFeature, useProjectList } from '../../../hooks/useLookups';
import { FeatureOff } from '../../settings/components/FeatureOff';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { systems } from '../../../config/systems';
import type { SystemId } from '../../../types/domain';
import { useAmc, useDevices, useTickets } from '../../backoffice/api';
import { serviceRepository } from '../../service/repository';
import { warrantyStatusOf } from '../../service/warranty';
import { aiProvider } from '..';
import {
  approveCallReview,
  createCallReview,
  rejectCallReview,
  serviceCalls,
  ticketPriorityOf,
  type CallReviewDraft
} from '../callReview';

/** What the reviewer confirms before the ticket is created. */
interface TicketFields {
  clientId: string;
  system: string;
  serial: string;
}

const fieldClass = 'mt-1.5 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-fg';

/** The AI call review, while Settings › Features has it on (not part of the approved requirements: ACC-02 / RPT-01). */
export function CallReviewPage() {
  const { t } = useTranslation();
  const on = useFeature('aiCallReview');
  if (on) return <CallReview />;
  return (
    <div className={page}>
      <PageHeader title={t('ai.callReview.title')} description={t('ai.callReview.subtitle')} />
      <FeatureOff id="aiCallReview" />
    </div>
  );
}

function CallReview() {
  const { t } = useTranslation();
  const f = useFormat();
  const { user, role } = usePermission();
  // Opening a ticket from a call is for Customer Service, the Maintenance Manager and management.
  const canDecide = mayCall(role, 'service', 'createTicketFromCall', false);
  const noAccess = canDecide ? undefined : t('common.noPermission');
  const projects = useProjectList();
  const clients = useClientList();
  const tickets = useTickets();
  const devices = useDevices();
  const amcs = useAmc();
  const createTicket = useCommand(serviceRepository.createTicketFromCall);
  // The selected call is kept in the URL (`?open=<call id>`), so a link opens that call's review.
  const [openId, setOpen] = useRecordParam();
  const [reviews, setReviews] = useState<Record<string, CallReviewDraft>>({});
  const [fields, setFields] = useState<Record<string, TicketFields>>({});
  const call = serviceCalls.find((item) => item.id === openId) ?? serviceCalls[0];
  const unknownCall = Boolean(openId && !serviceCalls.some((item) => item.id === openId));
  useEffect(() => {
    if (!unknownCall) return;
    toast.error(t('records.notFound'), { id: 'record-not-found' });
    setOpen(null);
  }, [unknownCall, setOpen, t]);
  // A ticket already opened from this call (it survives a reload: the review state does not).
  const ticketFor = (callId: string) => (tickets.data ?? []).find((x) => x.callId === callId);
  const existing = ticketFor(call.id);
  const draft = reviews[call.id];
  const review =
    draft && existing && draft.status === 'pending'
      ? { ...draft, status: 'approved' as const, createdTicketId: existing.code }
      : draft;
  const project = projects.find((p) => p.id === review?.linkedProjectId);
  const ticketFields: TicketFields = fields[call.id] ?? {
    clientId: project?.clientId ?? '',
    system: project?.systems[0] ?? '',
    serial: ''
  };
  const installed = (devices.data ?? []).filter((d) => project && d.projectId === project.id);
  const device = installed.find((d) => d.serial === ticketFields.serial);
  const warranty = warrantyStatusOf({
    projectId: project?.id,
    clientId: ticketFields.clientId || undefined,
    system: (ticketFields.system || undefined) as SystemId | undefined,
    device,
    project,
    amcs: amcs.data ?? []
  });
  const setField = (patch: Partial<TicketFields>) =>
    setFields((current) => ({ ...current, [call.id]: { ...ticketFields, ...patch } }));
  const missing = !ticketFields.clientId || !ticketFields.system;

  useEffect(() => {
    if (reviews[call.id]) return;
    let active = true;
    void aiProvider.summarizeCall(call.transcript).then((suggestion) => {
      if (active) setReviews((current) => ({ ...current, [call.id]: createCallReview(call.id, suggestion) }));
    });
    return () => {
      active = false;
    };
  }, [call, reviews]);

  const counts = useMemo(() => {
    const statusOf = (id: string) =>
      (tickets.data ?? []).some((x) => x.callId === id) ? 'approved' : (reviews[id]?.status ?? 'pending');
    return {
      pending: serviceCalls.filter((item) => statusOf(item.id) === 'pending').length,
      approved: serviceCalls.filter((item) => statusOf(item.id) === 'approved').length
    };
  }, [reviews, tickets.data]);

  const approve = (current: CallReviewDraft) =>
    createTicket.mutate(
      {
        callId: current.callId,
        clientId: ticketFields.clientId,
        projectId: project?.id,
        system: ticketFields.system as SystemId,
        subject: { en: current.summary, ar: current.summary },
        serial: ticketFields.serial || undefined,
        priority: ticketPriorityOf(current.suggestedPriority)
      },
      {
        onSuccess: (ticket) => {
          update(approveCallReview(current, user.id, ticket.code));
          toast.success(t('ai.callReview.created', { id: ticket.code }));
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );

  const update = (patch: Partial<CallReviewDraft>) =>
    setReviews((current) => ({ ...current, [call.id]: { ...current[call.id], ...patch } }));

  return (
    <div className={page}>
      <PageHeader title={t('ai.callReview.title')} description={t('ai.callReview.subtitle')} />
      <div className="flex flex-wrap gap-2">
        <Badge tone="warning">{t('ai.callReview.pendingCount', { value: counts.pending })}</Badge>
        <Badge tone="success">{t('ai.callReview.approvedCount', { value: counts.approved })}</Badge>
        <Badge tone="info">{t('ai.callReview.approvalNotice')}</Badge>
      </div>

      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <div className="border-b border-line px-4 py-3 text-sm font-semibold">{t('ai.callReview.incoming')}</div>
          <div className="divide-y divide-line">
            {serviceCalls.map((item) => {
              const status = ticketFor(item.id) ? 'approved' : (reviews[item.id]?.status ?? 'pending');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setOpen(item.id)}
                  aria-current={item.id === call.id ? 'true' : undefined}
                  className={`w-full px-4 py-3 text-start hover:bg-surface-2 ${item.id === call.id ? 'bg-primary-soft' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-mono text-xs">
                      <PhoneCallIcon className="size-3.5" />
                      {item.id}
                    </span>
                    <Badge tone={status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'warning'}>
                      {t(`ai.callReview.status.${status}`)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-fg-muted">{item.caller}</p>
                  <p className="mt-1 text-[11px] text-fg-subtle">
                    {f.date(item.receivedAt)} · {f.time(item.receivedAt)}
                  </p>
                </button>
              );
            })}
          </div>
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="min-h-[520px] p-5">
            <h2 className="text-sm font-semibold">{t('ai.callReview.transcript')}</h2>
            <div className="mt-4 rounded-xl border border-line bg-surface-2 p-4 text-sm leading-7 text-fg-muted">
              {call.transcript}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-fg-subtle">{t('ai.callReview.caller')}</dt>
                <dd className="mt-1 font-medium">{call.caller}</dd>
              </div>
              <div>
                <dt className="text-fg-subtle">{t('ai.callReview.received')}</dt>
                <dd className="mt-1 font-medium">
                  {f.date(call.receivedAt)} · {f.time(call.receivedAt)}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="min-h-[520px] p-5">
            <div className="flex items-center gap-2">
              <SparklesIcon className="size-4 text-accent" />
              <h2 className="text-sm font-semibold">{t('ai.callReview.suggestion')}</h2>
            </div>
            {!review ? (
              <div className="mt-4 space-y-3">
                <Skeleton className="h-28" />
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <label className="block text-xs font-medium text-fg-muted">
                  {t('ai.callReview.summary')}
                  <textarea
                    value={review.summary}
                    onChange={(event) => update({ summary: event.target.value })}
                    disabled={review.status !== 'pending'}
                    rows={5}
                    className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-normal text-fg outline-none focus:border-accent disabled:opacity-60"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-fg-muted">
                    {t('ai.callReview.priority')}
                    <select
                      value={review.suggestedPriority}
                      onChange={(event) =>
                        update({ suggestedPriority: event.target.value as CallReviewDraft['suggestedPriority'] })
                      }
                      disabled={review.status !== 'pending'}
                      className="mt-1.5 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-fg"
                    >
                      {(['low', 'medium', 'high', 'urgent'] as const).map((value) => (
                        <option key={value} value={value}>
                          {t(`ai.callReview.priorities.${value}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-medium text-fg-muted">
                    {t('ai.callReview.category')}
                    <select
                      value={review.suggestedCategory}
                      onChange={(event) =>
                        update({ suggestedCategory: event.target.value as CallReviewDraft['suggestedCategory'] })
                      }
                      disabled={review.status !== 'pending'}
                      className="mt-1.5 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-fg"
                    >
                      {(['maintenance', 'warranty', 'complaint'] as const).map((value) => (
                        <option key={value} value={value}>
                          {t(`ai.callReview.categories.${value}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <dl className="grid gap-3 rounded-lg bg-surface-2 p-3 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-fg-subtle">{t('ai.callReview.project')}</dt>
                    <dd className="mt-1 font-mono font-medium">{project?.code ?? t('ai.callReview.noProject')}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-subtle">{t('ai.callReview.warranty')}</dt>
                    <dd className="mt-1 font-medium">
                      {warranty
                        ? t(`svc.warrantyStatus.${warranty}`)
                        : review.suggestedCategory === 'warranty'
                          ? t('ai.callReview.warrantyLikely')
                          : t('ai.callReview.warrantyUnknown')}
                    </dd>
                  </div>
                </dl>
                {review.status === 'pending' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {!project && (
                      <label className="text-xs font-medium text-fg-muted sm:col-span-2">
                        {t('svc.col.client')}
                        <select
                          value={ticketFields.clientId}
                          onChange={(event) => setField({ clientId: event.target.value })}
                          className={fieldClass}
                        >
                          <option value="">{t('common.choose')}</option>
                          {clients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {f.l(c.name)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="text-xs font-medium text-fg-muted">
                      {t('materials.col.system')}
                      <select
                        value={ticketFields.system}
                        onChange={(event) => setField({ system: event.target.value })}
                        className={fieldClass}
                      >
                        <option value="">{t('common.choose')}</option>
                        {systems.map((s) => (
                          <option key={s.id} value={s.id}>
                            {f.l(s.label)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {installed.length > 0 && (
                      <label className="text-xs font-medium text-fg-muted">
                        {t('svc.device.label')}
                        <select
                          value={ticketFields.serial}
                          onChange={(event) => setField({ serial: event.target.value })}
                          className={fieldClass}
                        >
                          <option value="">{t('svc.device.none')}</option>
                          {installed.map((d) => (
                            <option key={d.serial} value={d.serial}>
                              {d.serial} · {d.model}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}

                {review.status === 'pending' ? (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                    <Button
                      variant="danger"
                      icon={<XIcon />}
                      disabledReason={noAccess}
                      onClick={() => {
                        update(rejectCallReview(review));
                        toast.success(t('ai.callReview.rejected'));
                      }}
                    >
                      {t('ai.callReview.reject')}
                    </Button>
                    <Button
                      variant="primary"
                      icon={<CheckIcon />}
                      loading={createTicket.isPending}
                      disabledReason={noAccess ?? (missing ? t('ai.callReview.needClientSystem') : undefined)}
                      onClick={() => approve(review)}
                    >
                      {t('ai.callReview.approve')}
                    </Button>
                  </div>
                ) : (
                  <div
                    className={`rounded-lg p-3 text-sm ${review.status === 'approved' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}
                  >
                    {review.status === 'approved'
                      ? t('ai.callReview.approvedBy', { name: f.l(user.name), id: review.createdTicketId })
                      : t('ai.callReview.rejectedState')}
                    {review.status === 'approved' && existing && (
                      <Link
                        to="/service/tickets"
                        search={{ ticket: existing.id }}
                        className="ms-2 font-medium underline"
                      >
                        {t('svc.openTicket', { code: existing.code })}
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
