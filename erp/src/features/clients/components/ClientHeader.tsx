import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  CalendarIcon,
  FilePlus2Icon,
  MapPinIcon,
  MegaphoneIcon,
  MessageSquarePlusIcon,
  PencilLineIcon,
  WorkflowIcon
} from 'lucide-react';
import { cityById } from '../../../config/cities';

import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { Card } from '../../../components/ui/Card';
import { Avatar } from '../../../components/ui/Avatar';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FollowUpDialog } from '../../sales/components/FollowUpDialog';
import type { Client360 } from '../api';
import { useCampaignById, useEmployeeById } from '../../../hooks/useLookups';
import { useOpenQuickForm, useQuickForms } from '../../../hooks/useQuickForms';
import { ClientDetailsDialog } from './ClientDetailsDialog';
import { useCreditByClient } from '../../backoffice/api';
import { CreditHoldBadge } from '../../finance/components/CreditControl';

export function ClientHeader({ data }: { data: Client360 }) {
  const credit = useCreditByClient();
  const employeeById = useEmployeeById();
  const campaignById = useCampaignById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const [logging, setLogging] = useState(false);
  const [editing, setEditing] = useState(false);
  const openQuickForm = useOpenQuickForm();
  // Generating a quotation (from an approved BOQ) is the Quick New quotation form.
  const quotationForm = useQuickForms().find((form) => form.id === 'quotation');
  const { client } = data;
  const owner = employeeById(client.ownerId);
  const activeProjects = data.projects.filter((p) => p.progress < 100).length;
  const openTickets = data.tickets.filter((x) => x.status !== 'resolved').length;
  const money = (v: number) => f.money(v, { compact: true });

  const stats = [
    { label: t('client360.ltv'), value: money(client.lifetimeValue) },
    { label: t('client360.outstanding'), value: money(client.outstanding), warn: client.outstanding > 0 },
    { label: t('client360.activeProjects'), value: f.number(activeProjects) },
    { label: t('client360.openTickets'), value: f.number(openTickets), warn: openTickets > 0 },
    { label: t('client360.amc'), value: data.amc ? t('client360.amcActive') : t('client360.amcNone') }
  ];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <Avatar name={f.l(client.name)} seed={client.id} size="xl" square />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{f.l(client.name)}</h1>
              <StatusBadge status={client.status} />
              <Badge>{t(`clients.type.${client.type}`)}</Badge>
              <CreditHoldBadge status={credit.get(client.id)} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-muted">
              <span className="font-mono text-xs text-fg-subtle">{client.code}</span>
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-3.5" />
                {f.l(cityById[client.cityId].name)}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarIcon className="size-3.5" />
                {t('client360.since', { date: f.date(client.since) })}
              </span>
              <span className="inline-flex items-center gap-1">
                <MegaphoneIcon className="size-3.5" />
                {f.l(campaignById(client.campaignId)?.name)}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2 text-[13px]">
              <Avatar name={f.l(owner?.name)} seed={owner?.id} size="sm" />
              <span className="text-fg-subtle">{t('client360.owner')}</span>
              <span className="font-medium">{f.l(owner?.name)}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            icon={<PencilLineIcon />}
            onClick={() => setEditing(true)}
            disabledReason={can('sales', 'edit') ? undefined : t('common.noPermission')}
          >
            {t('crmForms.client.edit')}
          </Button>
          <Button
            size="sm"
            icon={<MessageSquarePlusIcon />}
            onClick={() => setLogging(true)}
            disabledReason={can('sales', 'create') ? undefined : t('common.noPermission')}
          >
            {t('client360.logActivity')}
          </Button>
          {data.workflow && (
            <Button
              size="sm"
              icon={<WorkflowIcon />}
              onClick={() => navigate({ to: '/workflow', search: { case: data.workflow?.id } })}
            >
              {t('client360.openWorkflow')}
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            icon={<FilePlus2Icon />}
            onClick={() => quotationForm && openQuickForm(quotationForm)}
            disabledReason={quotationForm ? undefined : t('common.noPermission')}
          >
            {t('client360.newQuotation')}
          </Button>
        </div>
      </div>
      <dl className="grid grid-cols-2 border-t border-line sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s, i) => (
          <div key={s.label} className={`px-5 py-3 ${i > 0 ? 'border-s border-line' : ''}`}>
            <dt className="text-xs text-fg-subtle">{s.label}</dt>
            <dd className={`mt-0.5 text-[15px] font-semibold tabular-nums ${s.warn ? 'text-warning' : ''}`}>
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
      <FollowUpDialog open={logging} onClose={() => setLogging(false)} clientId={client.id} />
      <ClientDetailsDialog client={editing ? client : null} onClose={() => setEditing(false)} />
    </Card>
  );
}
