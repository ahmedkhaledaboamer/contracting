import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon, FlagIcon, RotateCcwIcon, XIcon } from 'lucide-react';
import type { Deal } from '../../../types/domain';
import { useFixedList, useStageById } from '../../../hooks/useFixedLists';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { useRecordLinks } from '../../../hooks/useOpenRecord';
import { useSurveys } from '../../handoff/api';
import { usePermission } from '../../../hooks/usePermission';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { FormDialog } from '../../../components/ui/FormDialog';
import { salesRepository } from '../repository';
import { reasonSchema } from '../schemas';
import { useCampaignById, useClientById, useEmployeeById, useQuotationList } from '../../../hooks/useLookups';

/** A pipeline deal's details, opened by clicking its card or from `/sales/pipeline?open=<id>`. */
export function DealDetails({
  deal,
  onClose,
  onReopen,
  onRequestLost
}: {
  deal: Deal;
  onClose: () => void;
  onReopen?: (deal: Deal) => void;
  /** Opens the Lost request form (the same one as dropping the card on the Lost column). */
  onRequestLost?: (deal: Deal) => void;
}) {
  const { t } = useTranslation();
  const { role } = usePermission();
  const decide = useCommand(salesRepository.decideLost);
  const [rejecting, setRejecting] = useState(false);
  const lostRequests = deal.lostRequests ?? [];
  const pending =
    lostRequests[lostRequests.length - 1]?.status === 'pending' ? lostRequests[lostRequests.length - 1] : undefined;
  const isManager = role === 'salesManager';
  const runDecision = (approve: boolean, comment?: string) =>
    decide.mutate(
      { id: deal.id, approve, comment },
      {
        onSuccess: (saved) => {
          toast.success(t(approve ? 'pipeline.lost.approved' : 'pipeline.lost.rejected', { code: saved.code }));
          setRejecting(false);
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  const f = useFormat();
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const campaignById = useCampaignById();
  const quotations = useQuotationList();
  const links = useRecordLinks();
  const stageById = useStageById();
  const lostReasons = useFixedList('lossReasons');
  const stage = stageById[deal.stage];
  const quotation = quotations
    .filter((q) => q.dealId === deal.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const reason = lostReasons.find((r) => r.id === deal.lostReason);
  // The deal's latest site survey, so Sales sees where Pre-Sales stands without leaving the deal.
  const survey = (useSurveys().data ?? [])
    .filter((x) => x.dealId === deal.id)
    .sort((a, b) => b.code.localeCompare(a.code))[0];

  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${deal.code} · ${f.l(deal.title)}`}
      subtitle={<Badge tone="info">{f.l(stage.label)}</Badge>}
      fields={[
        { label: t('recSales.clientField'), value: f.l(clientById(deal.clientId)?.name) },
        { label: t('pipeline.owner'), value: f.l(employeeById(deal.ownerId)?.name) },
        { label: t('recSales.value'), value: f.money(deal.value) },
        { label: t('recSales.probability'), value: f.percent(stage.probability) },
        { label: t('pipeline.score'), value: f.number(deal.score) },
        { label: t('pipeline.daysInStage'), value: f.number(deal.daysInStage) },
        { label: t('leads.col.source'), value: f.l(campaignById(deal.campaignId)?.name) },
        {
          label: t('recSales.survey'),
          value: survey ? `${survey.code} · ${t(`status.${survey.status}`)}` : t('recSales.noSurvey')
        },
        {
          label: t('lead.projectType'),
          value: deal.projectType ? t(`lead.projectTypes.${deal.projectType}`) : undefined
        },
        { label: t('recSales.created'), value: f.date(deal.createdAt) },
        { label: t('recSales.expectedClose'), value: f.date(deal.expectedClose) },
        {
          label: t('pipeline.systems'),
          value: deal.systems.map((s) => f.l(systemById[s].label)).join(', '),
          full: true
        },
        ...(reason ? [{ label: t('pipeline.lostReason'), value: f.l(reason.label), full: true }] : []),
        ...(deal.reopened
          ? [
              {
                label: t('recSales.reopened'),
                value: `${f.date(deal.reopened.at)} · ${f.l(employeeById(deal.reopened.by)?.name)} · ${deal.reopened.reason}`,
                full: true
              }
            ]
          : [])
      ]}
      links={links([
        { nav: 'clients', label: t('recSales.client'), to: `/clients/${deal.clientId}` },
        {
          nav: 'quotations',
          label: quotation ? `${t('recSales.quotation')} ${quotation.code}` : t('recSales.quotation'),
          to: quotation && `/sales/quotations?open=${quotation.id}`
        },
        {
          nav: 'site-surveys',
          label: survey ? `${t('recSales.survey')} ${survey.code}` : t('recSales.survey'),
          to: survey && `/presales/surveys?survey=${survey.code}`
        },
        { nav: 'campaigns', label: t('recSales.campaign'), to: `/marketing/campaigns?open=${deal.campaignId}` }
      ])}
      actions={
        deal.stage === 'lost' && onReopen ? (
          <Button size="sm" icon={<RotateCcwIcon />} onClick={() => onReopen(deal)}>
            {t('pipeline.reopen.action')}
          </Button>
        ) : pending && isManager ? (
          <>
            <Button
              size="sm"
              variant="danger"
              icon={<CheckIcon />}
              loading={decide.isPending}
              onClick={() => runDecision(true)}
            >
              {t('pipeline.lost.approve')}
            </Button>
            <Button size="sm" variant="ghost" icon={<XIcon />} onClick={() => setRejecting(true)}>
              {t('pipeline.lost.reject')}
            </Button>
          </>
        ) : pending ? (
          <span className="text-xs text-warning">{t('pipeline.lost.pendingBadge')}</span>
        ) : deal.stage !== 'won' && deal.stage !== 'handover' && onRequestLost ? (
          <Button size="sm" variant="ghost" icon={<FlagIcon />} onClick={() => onRequestLost(deal)}>
            {t(isManager ? 'pipeline.lost.closeTitle' : 'pipeline.lost.requestTitle')}
          </Button>
        ) : undefined
      }
    >
      {lostRequests.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[13px] font-semibold">{t('pipeline.lost.history')}</h3>
          <ol className="space-y-2">
            {[...lostRequests].reverse().map((r, i) => (
              <li key={i} className="rounded-lg border border-line px-3 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={r.status === 'approved' ? 'danger' : r.status === 'rejected' ? 'success' : 'warning'}>
                    {t(`pipeline.lost.status.${r.status}`)}
                  </Badge>
                  <span className="font-medium">
                    {f.l(lostReasons.find((x) => x.id === r.reason)?.label) || r.reason}
                  </span>
                </div>
                {r.details && <p className="mt-1 text-xs">{r.details}</p>}
                <p className="mt-1 text-xs text-fg-subtle">
                  {t('pipeline.lost.requestedBy', {
                    name: f.l(employeeById(r.requestedBy)?.name) || r.requestedBy,
                    date: f.dateWith(r.requestedAt, {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit'
                    }),
                    stage: f.l(stageById[r.fromStage]?.label)
                  })}
                </p>
                {r.decidedAt && (
                  <p className="text-xs text-fg-subtle">
                    {t('pipeline.lost.decidedBy', {
                      name: f.l(employeeById(r.decidedBy ?? '')?.name) || r.decidedBy,
                      date: f.dateWith(r.decidedAt, {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                    })}
                    {r.comment && ` · ${r.comment}`}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      <FormDialog
        key={`lost-reject-${deal.id}`}
        schema={reasonSchema}
        serverError={decide.error}
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={t('pipeline.lost.rejectTitle', { code: deal.code })}
        description={t('pipeline.lost.rejectHint')}
        submitLabel={t('pipeline.lost.reject')}
        busy={decide.isPending}
        fields={[{ name: 'reason', label: t('pipeline.lost.comment'), type: 'textarea', required: true, full: true }]}
        onSubmit={(v) => runDecision(false, v.reason)}
      />
    </RecordDetails>
  );
}
