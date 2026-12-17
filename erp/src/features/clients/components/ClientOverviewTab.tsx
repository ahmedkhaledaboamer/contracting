import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { usePermission } from '../../../hooks/usePermission';
import { MailIcon, PhoneIcon, MapPinIcon } from 'lucide-react';
import { cityById } from '../../../config/cities';

import { systemById } from '../../../config/systems';
import { useStageById } from '../../../hooks/useFixedLists';
import { useFormat } from '../../../lib/format';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Avatar } from '../../../components/ui/Avatar';
import { Timeline } from '../../../components/ui/Timeline';
import type { Client360 } from '../api';
import { useCampaignById, useEmployeeById } from '../../../hooks/useLookups';

export function ClientOverviewTab({ data }: { data: Client360 }) {
  const campaignById = useCampaignById();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const stageById = useStageById();
  const { client } = data;
  const router = useRouter();
  const canOpenDeal = usePermission().canNav('pipeline');
  const info: [string, string][] = [
    [t('client360.info.type'), t(`clients.type.${client.type}`)],
    [t('client360.info.city'), f.l(cityById[client.cityId].name)],
    [t('client360.info.currency'), client.currency],
    [t('client360.info.vat'), f.percent(client.vat)],
    [t('client360.info.source'), f.l(campaignById(client.campaignId)?.name)],
    [t('client360.info.owner'), f.l(employeeById(client.ownerId)?.name)]
  ];

  const openDeals = data.deals.filter((d) => !['lost', 'handover'].includes(d.stage));

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Card>
          <CardHeader title={t('client360.profile')} />
          <dl className="grid gap-x-6 gap-y-3 px-5 pb-5 sm:grid-cols-3">
            {info.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-fg-subtle">{k}</dt>
                <dd className="mt-0.5 text-[13px] font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="border-t border-line px-5 py-4">
            <p className="mb-2 text-xs text-fg-subtle">{t('client360.systems')}</p>
            <div className="flex flex-wrap gap-1.5">
              {client.systems.map((s) => {
                const def = systemById[s];
                const Icon = def.icon;
                return (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-xs font-medium"
                  >
                    <Icon className="size-3.5" style={{ color: def.color }} />
                    {f.l(def.label)}
                  </span>
                );
              })}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title={t('client360.contacts')}
            subtitle={t('client360.contactsSub', { n: f.number(client.contacts.length) })}
          />
          <ul className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
            {client.contacts.map((c, i) => (
              <li key={`${i}-${c.email}`} className="flex gap-3 rounded-lg border border-line p-3">
                <Avatar name={f.l(c.name)} seed={c.email} size="lg" />
                <div className="min-w-0 text-[13px]">
                  <p className="font-medium">{f.l(c.name)}</p>
                  <p className="text-xs text-fg-subtle">{f.l(c.role)}</p>
                  <a
                    href={`tel:${c.phone.replace(/\s/g, '')}`}
                    dir="ltr"
                    className="mt-1.5 flex items-center gap-1.5 text-xs text-fg-muted hover:text-accent"
                  >
                    <PhoneIcon className="size-3" />
                    {c.phone}
                  </a>
                  <a
                    href={`mailto:${c.email}`}
                    className="flex items-center gap-1.5 truncate text-xs text-fg-muted hover:text-accent"
                  >
                    <MailIcon className="size-3" />
                    {c.email}
                  </a>
                </div>
              </li>
            ))}
          </ul>
          {client.address && (
            <p className="flex items-start gap-1.5 px-5 pb-5 text-xs text-fg-muted">
              <MapPinIcon className="mt-0.5 size-3 shrink-0" />
              <span>
                <span className="text-fg-subtle">{t('lead.companyAddress')}: </span>
                {client.address}
              </span>
            </p>
          )}
        </Card>

        <Card>
          <CardHeader title={t('client360.openDeals')} subtitle={t('client360.openDealsSub')} />
          <ul className="divide-y divide-line px-5 pb-3">
            {openDeals.length === 0 && (
              <li className="py-3 text-[13px] text-fg-subtle">{t('client360.noOpenDeals')}</li>
            )}
            {openDeals.map((d) => {
              const stage = stageById[d.stage];
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    disabled={!canOpenDeal}
                    onClick={() => router.history.push(`/sales/pipeline?open=${d.id}`)}
                    className="flex w-full items-center gap-3 rounded-md py-2.5 text-start enabled:hover:bg-surface-2/60"
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{f.l(d.title)}</p>
                      <p className="text-xs text-fg-subtle">
                        <span className="font-mono">{d.code}</span> · {f.l(stage.label)}
                      </p>
                    </div>
                    <span className="text-[13px] font-semibold tabular-nums">
                      {f.money(d.value, { compact: true })}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card className="self-start">
        <CardHeader title={t('client360.recentActivity')} />
        <div className="px-5 pb-5">
          <Timeline
            items={data.timeline.slice(0, 5).map((e) => ({
              id: e.id,
              actor: f.l(employeeById(e.actorId)?.name),
              actorId: e.actorId,
              action: f.l(e.action),
              target: e.target,
              time: e.time,
              dept: e.dept
            }))}
          />
        </div>
      </Card>
    </div>
  );
}
