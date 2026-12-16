import { useState } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, GitBranchIcon } from 'lucide-react';

import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { ForbiddenPage } from '../../system/routes/ForbiddenPage';
import { buildChain, routeForStep } from '../../../utils/workflow';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Tabs } from '../../../components/ui/Tabs';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LinkedChain } from '../../../components/ui/LinkedChain';
import { Timeline } from '../../../components/ui/Timeline';
import { useClient360 } from '../api';
import { ClientHeader } from '../components/ClientHeader';
import { ClientOverviewTab } from '../components/ClientOverviewTab';
import { DocumentsTab, FinanceTab, ProjectsTab, QuotationsTab, ServiceTab } from '../components/ClientRecordTabs';
import { useEmployeeById } from '../../../hooks/useLookups';

type TabId = 'overview' | 'quotations' | 'projects' | 'finance' | 'service' | 'documents' | 'timeline';

export function ClientDetailPage() {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { clientId } = useParams({ strict: false }) as { clientId?: string };
  const { data, isLoading, isError, refetch } = useClient360(clientId);
  const [tab, setTab] = useState<TabId>('overview');
  const { ownDataOnly, user } = usePermission();
  if (ownDataOnly && data && data.client.ownerId !== user.id) return <ForbiddenPage />;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 p-4 sm:p-6 lg:p-8">
      <Link to="/clients" className="inline-flex items-center gap-1.5 text-[13px] text-fg-subtle hover:text-fg">
        <ArrowLeftIcon className="size-3.5 rtl:rotate-180" />
        {t('client360.back')}
      </Link>

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} message={t('client360.notFound')} />
        </Card>
      ) : isLoading || !data ? (
        <div className="space-y-4">
          <Skeleton className="h-[190px] rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-[320px] rounded-xl" />
        </div>
      ) : (
        <>
          <ClientHeader data={data} />

          <Card>
            <CardHeader
              title={t('client360.chain')}
              subtitle={
                data.workflow ? `${data.workflow.code} · ${f.l(data.workflow.title)}` : t('client360.chainNone')
              }
              icon={<GitBranchIcon className="size-4 text-accent" />}
              action={
                data.workflow && (
                  <Link
                    to="/workflow"
                    search={{ case: data.workflow.id }}
                    className="text-[13px] font-medium text-accent hover:underline"
                  >
                    {t('client360.viewTracker')}
                  </Link>
                )
              }
            />

            <div className="px-5 pb-4">
              {data.workflow ? (
                <LinkedChain
                  links={buildChain(data.workflow, f.l).map((c) => ({
                    ...c,
                    onClick: () => navigate({ to: routeForStep(c.index, data.client.id) })
                  }))}
                />
              ) : (
                <p className="text-[13px] text-fg-subtle">{t('client360.chainHint')}</p>
              )}
            </div>
          </Card>

          <Tabs<TabId>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'overview', label: t('client360.tabs.overview') },
              { id: 'quotations', label: t('client360.tabs.quotations'), count: data.quotations.length },
              { id: 'projects', label: t('client360.tabs.projects'), count: data.projects.length },
              { id: 'finance', label: t('client360.tabs.finance'), count: data.invoices.length },
              { id: 'service', label: t('client360.tabs.service'), count: data.tickets.length },
              { id: 'documents', label: t('client360.tabs.documents'), count: data.documents.length },
              { id: 'timeline', label: t('client360.tabs.timeline') }
            ]}
          />

          <div role="tabpanel">
            {tab === 'overview' && <ClientOverviewTab data={data} />}
            {tab === 'quotations' && <QuotationsTab data={data} />}
            {tab === 'projects' && <ProjectsTab data={data} />}
            {tab === 'finance' && <FinanceTab data={data} />}
            {tab === 'service' && <ServiceTab data={data} />}
            {tab === 'documents' && <DocumentsTab data={data} />}
            {tab === 'timeline' && (
              <Card className="p-5">
                <Timeline
                  items={data.timeline.map((e) => ({
                    id: e.id,
                    actor: f.l(employeeById(e.actorId)?.name),
                    actorId: e.actorId,
                    action: f.l(e.action),
                    target: e.target,
                    time: e.time,
                    dept: e.dept
                  }))}
                />
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}
