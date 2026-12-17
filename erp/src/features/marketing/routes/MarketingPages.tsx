import { useMemo, useState, type ReactNode } from 'react';
import { useCampaignMetricColumns } from '../metricColumns';
import { costPerLead } from '../metrics';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  CalendarRangeIcon,
  ChartColumnIcon,
  CheckIcon,
  GlobeIcon,
  ListIcon,
  PaletteIcon,
  PencilLineIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
  SendIcon
} from 'lucide-react';
import type { ContentPost, DesignRequest, SeoKeyword } from '../../../types/records';
import { useAppDispatch } from '../../../store';
import { openDialog } from '../../../store/uiSlice';

import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import type { CampaignRow } from '../../../types/records';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { FormDialog, type FormField } from '../../../components/ui/FormDialog';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { marketingRepository } from '../repository';
import { MonthCalendar } from '../../../components/ui/MonthCalendar';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { SimpleBarChart } from '../../../components/ui/SimpleBarChart';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useLeads } from '../../handoff/api';
import { LeadsTable } from '../../sales/components/LeadsTable';
import {
  useCampaigns,
  useContentPosts,
  useCreateDesignRequest,
  useCreatePost,
  useDesignRequests,
  useSeoKeywords,
  useSetDesignStatus,
  useSetPostStatus
} from '../api';
import { currentTime } from '../../../lib/dates';
import { page } from '../../../lib/layout';
import {
  useCampaignById,
  useCampaignList,
  useEmployeeById,
  useEmployeeList,
  useFeature
} from '../../../hooks/useLookups';
import { FeatureOff } from '../../settings/components/FeatureOff';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { CampaignDetails } from '../components/CampaignDetails';
import { contentPostSchema, designRequestSchema } from '../schemas';

const byId = (r: { id: string }) => r.id;
const byCode = (r: { code: string }) => [r.code];

const platforms = ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'YouTube', 'Blog'];
const dots: Record<ContentPost['status'], string> = {
  idea: 'bg-zinc-400',
  inDesign: 'bg-amber-500',
  scheduled: 'bg-sky-500',
  published: 'bg-emerald-500'
};

/**
 * The agency-style screens (content calendar, design requests, website & SEO) while Settings › Features has digital
 * marketing on; otherwise their title over the note that the feature is off.
 */
function DigitalMarketing({ screen, children }: { screen: 'content' | 'design' | 'seo'; children: ReactNode }) {
  const { t } = useTranslation();
  const on = useFeature('digitalMarketing');
  if (on) return children;
  return (
    <div className={page}>
      <PageHeader title={t(`${screen}.title`)} description={t(`${screen}.subtitle`)} />
      <FeatureOff id="digitalMarketing" />
    </div>
  );
}

export function ContentCalendarPage() {
  return (
    <DigitalMarketing screen="content">
      <ContentCalendar />
    </DigitalMarketing>
  );
}

function ContentCalendar() {
  const campaignById = useCampaignById();
  const campaigns = useCampaignList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const k = useColumnKit<ContentPost>();
  const { data, isLoading, isError, refetch } = useContentPosts();
  const create = useCreatePost();
  const setStatus = useSetPostStatus();
  const [view, setView] = useState<'month' | 'list'>('month');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ContentPost | null>(null);
  const [deleting, setDeleting] = useState<ContentPost | null>(null);
  const updatePost = useCommand(marketingRepository.updatePost);
  const deletePost = useCommand(marketingRepository.deletePost);
  const rows = data ?? [];
  const details = useOpenRecord(data, byId, { keys: byCode });
  const employeeById = useEmployeeById();
  const recordLinks = useRecordLinks();
  const canEdit = can('marketing', 'edit');
  const canDelete = can('marketing', 'delete');
  const noAccess = t('common.noPermission');
  const publishedReason = t('crmForms.blocked.postPublished');

  const rowActions = (r: ContentPost) => (
    <div className="flex justify-end gap-1">
      <Button
        size="xs"
        variant="ghost"
        icon={<PencilLineIcon />}
        disabledReason={!canEdit ? noAccess : r.status === 'published' ? publishedReason : undefined}
        onClick={() => setEditing(r)}
      >
        {t('crmForms.post.edit')}
      </Button>
      <Button
        size="xs"
        variant="ghost"
        icon={<Trash2Icon />}
        disabledReason={!canDelete ? noAccess : r.status === 'published' ? publishedReason : undefined}
        onClick={() => setDeleting(r)}
      >
        {t('crmForms.post.delete')}
      </Button>
    </div>
  );

  const columns = useMemo<ColumnDef<ContentPost>[]>(
    () => [
      k.code(t('content.col.code'), (r) => r.code),
      k.text('title', t('content.col.title'), (r) => f.l(r.title), true),
      k.label(
        'platform',
        t('content.col.platform'),
        (r) => r.platform,
        (r) => r.platform
      ),
      k.label(
        'campaign',
        t('content.col.campaign'),
        (r) => r.campaignId,
        (r) => f.l(campaignById(r.campaignId)?.name)
      ),
      k.status('status', t('content.col.status'), (r) => r.status),
      k.date('publish', t('content.col.publish'), (r) => r.publishAt),
      k.employee('owner', t('content.col.owner'), (r) => r.ownerId),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, campaignById, canEdit, canDelete, noAccess, publishedReason]
  );
  const postFields: FormField[] = [
    { name: 'title', label: t('content.col.title'), required: true, full: true },
    {
      name: 'platform',
      label: t('content.col.platform'),
      type: 'select',
      required: true,
      options: platforms.map((v) => ({ value: v, label: v }))
    },
    {
      name: 'campaignId',
      label: t('content.col.campaign'),
      type: 'select',
      required: true,
      options: campaigns.map((c) => ({ value: c.id, label: f.l(c.name) }))
    },
    { name: 'publishAt', label: t('content.col.publish'), type: 'date', required: true }
  ];

  return (
    <div className={page}>
      <PageHeader
        title={t('content.title')}
        description={t('content.subtitle')}
        actions={
          <>
            <SegmentedControl<'month' | 'list'>
              ariaLabel={t('content.view')}
              value={view}
              onChange={setView}
              options={[
                {
                  value: 'month',
                  label: (
                    <>
                      <CalendarRangeIcon />
                      {t('content.month')}
                    </>
                  )
                },
                {
                  value: 'list',
                  label: (
                    <>
                      <ListIcon />
                      {t('content.list')}
                    </>
                  )
                }
              ]}
            />

            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setAdding(true)}
              disabledReason={can('marketing', 'create') ? undefined : noAccess}
            >
              {t('content.new')}
            </Button>
          </>
        }
      />

      {view === 'list' ? (
        <DataTable<ContentPost>
          data={rows}
          columns={columns}
          getRowId={(r) => r.id}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          exportName="content-calendar"
          exportTitle={t('content.title')}
          canExport={can('marketing', 'export')}
          searchPlaceholder={t('content.search')}
          onRowClick={details.open}
          initialSorting={[{ id: 'publish', desc: true }]}
          filters={[
            {
              columnId: 'status',
              label: t('content.col.status'),
              options: ['idea', 'inDesign', 'scheduled', 'published'].map((v) => ({
                value: v,
                label: t(`status.${v}`)
              }))
            },
            {
              columnId: 'platform',
              label: t('content.col.platform'),
              options: platforms.map((v) => ({ value: v, label: v }))
            }
          ]}
          bulkActions={(selected, clear) => (
            <Button
              size="xs"
              icon={<SendIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() =>
                setStatus.mutate(
                  { ids: selected.map((p) => p.id), status: 'published' },
                  {
                    onSuccess: () => {
                      toast.success(t('common.updated'));
                      clear();
                    },
                    onError: () => toast.error(t('common.errorTitle'))
                  }
                )
              }
            >
              {t('content.publish')}
            </Button>
          )}
          emptyState={
            <EmptyState icon={CalendarRangeIcon} title={t('content.emptyTitle')} description={t('content.emptyBody')} />
          }
        />
      ) : isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-[620px] rounded-xl" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={CalendarRangeIcon} title={t('content.emptyTitle')} description={t('content.emptyBody')} />
        </Card>
      ) : (
        <MonthCalendar
          items={rows.map((p) => ({
            id: p.id,
            date: p.publishAt,
            title: `${p.platform} · ${f.l(p.title)}`,
            dot: dots[p.status],
            onClick: () => details.open(p)
          }))}
        />
      )}
      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.title)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('content.col.platform'), value: details.record.platform },
            { label: t('content.col.campaign'), value: f.l(campaignById(details.record.campaignId)?.name) },
            { label: t('content.col.publish'), value: f.date(details.record.publishAt) },
            { label: t('content.col.owner'), value: f.l(employeeById(details.record.ownerId)?.name) }
          ]}
          links={recordLinks([
            {
              nav: 'campaigns',
              label: t('recSales.campaign'),
              to: `/marketing/campaigns?open=${details.record.campaignId}`
            }
          ])}
          actions={rowActions(details.record)}
        />
      )}
      <FormDialog
        key={`edit-post-${editing?.id ?? 'none'}`}
        schema={contentPostSchema}
        serverError={updatePost.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('crmForms.post.editTitle')}
        description={editing?.code}
        submitLabel={t('common.save')}
        busy={updatePost.isPending}
        initial={
          editing
            ? {
                title: f.l(editing.title),
                platform: editing.platform,
                campaignId: editing.campaignId,
                publishAt: editing.publishAt.slice(0, 10)
              }
            : undefined
        }
        fields={postFields}
        onSubmit={(v) =>
          editing &&
          updatePost.mutate(
            { id: editing.id, ...v, publishAt: new Date(v.publishAt).toISOString() },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('crmForms.post.deleteTitle', { code: deleting?.code ?? '' })}
        description={t('crmForms.post.deleteBody')}
        confirmLabel={t('crmForms.post.delete')}
        onConfirm={() =>
          deleting &&
          deletePost.mutate(
            { id: deleting.id },
            {
              onSuccess: () => {
                toast.success(t('crmForms.post.deleted'));
                setDeleting(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        schema={contentPostSchema}
        serverError={create.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('content.new')}
        submitLabel={t('common.add')}
        busy={create.isPending}
        fields={postFields}
        onSubmit={(v) =>
          create.mutate(
            {
              title: { en: v.title, ar: v.title },
              platform: v.platform,
              campaignId: v.campaignId,
              ownerId: user.id,
              status: 'scheduled',
              publishAt: new Date(v.publishAt).toISOString()
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />
    </div>
  );
}

/** Inbound leads waiting for Marketing to hand them to Sales. */
export function LeadGenerationPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const { can } = usePermission();
  const inScope = useDataScope();
  const { data, isLoading, isError, refetch } = useLeads();
  const rows = useMemo(() => (data ?? []).filter(inScope), [data, inScope]);
  const scoped = data ? rows : undefined;
  const inbound = rows.filter((l) => l.status === 'new');
  const month = rows.filter((l) => new Date(l.createdAt).getTime() > currentTime() - 30 * 86_400_000);

  return (
    <div className={page}>
      <PageHeader
        title={t('leadGen.title')}
        description={t('leadGen.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => dispatch(openDialog('newLead'))}
            disabledReason={can('marketing', 'create') || can('sales', 'create') ? undefined : t('common.noPermission')}
          >
            {t('quick.newLead')}
          </Button>
        }
      />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('leadGen.inbound'), value: f.number(inbound.length), sub: t('leadGen.inboundSub') },
          { label: t('leadGen.month'), value: f.number(month.length) },
          { label: t('leadGen.handed'), value: f.number(rows.filter((l) => l.status !== 'new').length) },
          {
            label: t('leads.rate'),
            value: f.percent(
              rows.length ? (rows.filter((l) => l.status === 'converted').length / rows.length) * 100 : 0,
              1
            )
          }
        ]}
      />

      <LeadsTable
        rows={inbound}
        allRows={scoped}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="inbound-leads"
        exportTitle={t('leadGen.title')}
      />
    </div>
  );
}

export function DesignRequestsPage() {
  return (
    <DigitalMarketing screen="design">
      <DesignRequests />
    </DigitalMarketing>
  );
}

function DesignRequests() {
  const campaignById = useCampaignById();
  const campaigns = useCampaignList();
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const k = useColumnKit<DesignRequest>();
  const { data, isLoading, isError, refetch } = useDesignRequests();
  const create = useCreateDesignRequest();
  const setStatus = useSetDesignStatus();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DesignRequest | null>(null);
  const [withdrawing, setWithdrawing] = useState<DesignRequest | null>(null);
  const updateRequest = useCommand(marketingRepository.updateDesignRequest);
  const cancelRequest = useCommand(marketingRepository.cancelDesignRequest);
  const details = useOpenRecord(data, byId, { keys: byCode });
  const employeeById = useEmployeeById();
  const recordLinks = useRecordLinks();
  const canEdit = can('marketing', 'edit');
  const noAccess = t('common.noPermission');

  const rowActions = (r: DesignRequest) => (
    <div className="flex justify-end gap-1">
      <Button
        size="xs"
        variant="ghost"
        icon={<PencilLineIcon />}
        disabledReason={
          !canEdit ? noAccess : r.status === 'delivered' ? t('crmForms.blocked.designDelivered') : undefined
        }
        onClick={() => setEditing(r)}
      >
        {t('crmForms.design.edit')}
      </Button>
      <Button
        size="xs"
        variant="ghost"
        icon={<XIcon />}
        disabledReason={!canEdit ? noAccess : r.status !== 'open' ? t('crmForms.blocked.designStarted') : undefined}
        onClick={() => setWithdrawing(r)}
      >
        {t('crmForms.design.withdraw')}
      </Button>
    </div>
  );

  const columns = useMemo<ColumnDef<DesignRequest>[]>(
    () => [
      k.code(t('design.col.code'), (r) => r.code),
      k.text('title', t('design.col.title'), (r) => f.l(r.title), true),
      k.text('kind', t('design.col.kind'), (r) => f.l(r.kind)),
      k.label(
        'campaign',
        t('design.col.campaign'),
        (r) => r.campaignId,
        (r) => f.l(campaignById(r.campaignId)?.name)
      ),
      k.employee('requester', t('design.col.requester'), (r) => r.requesterId),
      k.status('priority', t('design.col.priority'), (r) => r.priority),
      k.status('status', t('design.col.status'), (r) => r.status),
      k.date('due', t('design.col.due'), (r) => r.dueDate),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, campaignById, canEdit, noAccess]
  );
  const designFields: FormField[] = [
    { name: 'title', label: t('design.col.title'), required: true, full: true },
    { name: 'kind', label: t('design.col.kind'), required: true },
    {
      name: 'campaignId',
      label: t('design.col.campaign'),
      type: 'select',
      required: true,
      options: campaigns.map((c) => ({ value: c.id, label: f.l(c.name) }))
    },
    {
      name: 'priority',
      label: t('design.col.priority'),
      type: 'select',
      required: true,
      options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: t(`status.${v}`) }))
    },
    { name: 'dueDate', label: t('design.col.due'), type: 'date', required: true }
  ];

  return (
    <div className={page}>
      <PageHeader
        title={t('design.title')}
        description={t('design.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('marketing', 'create') ? undefined : noAccess}
          >
            {t('design.new')}
          </Button>
        }
      />

      <DataTable<DesignRequest>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="design-requests"
        exportTitle={t('design.title')}
        canExport={can('marketing', 'export')}
        searchPlaceholder={t('design.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('design.col.status'),
            options: ['open', 'inProgress', 'review', 'delivered'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            columnId: 'priority',
            label: t('design.col.priority'),
            options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        bulkActions={(selected, clear) => (
          <Button
            size="xs"
            icon={<CheckIcon />}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() =>
              setStatus.mutate(
                { ids: selected.map((d) => d.id), status: 'delivered' },
                {
                  onSuccess: () => {
                    toast.success(t('common.updated'));
                    clear();
                  },
                  onError: () => toast.error(t('common.errorTitle'))
                }
              )
            }
          >
            {t('design.deliver')}
          </Button>
        )}
        emptyState={
          <EmptyState icon={PaletteIcon} title={t('design.emptyTitle')} description={t('design.emptyBody')} />
        }
      />

      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.title)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('design.col.kind'), value: f.l(details.record.kind) },
            { label: t('design.col.priority'), value: <StatusBadge status={details.record.priority} /> },
            { label: t('design.col.campaign'), value: f.l(campaignById(details.record.campaignId)?.name) },
            { label: t('design.col.due'), value: f.date(details.record.dueDate) },
            { label: t('design.col.requester'), value: f.l(employeeById(details.record.requesterId)?.name) },
            { label: t('recSales.designer'), value: f.l(employeeById(details.record.designerId)?.name) }
          ]}
          links={recordLinks([
            {
              nav: 'campaigns',
              label: t('recSales.campaign'),
              to: `/marketing/campaigns?open=${details.record.campaignId}`
            }
          ])}
          actions={rowActions(details.record)}
        />
      )}

      <FormDialog
        schema={designRequestSchema}
        serverError={create.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('design.new')}
        submitLabel={t('common.add')}
        busy={create.isPending}
        fields={designFields}
        onSubmit={(v) =>
          create.mutate(
            {
              title: { en: v.title, ar: v.title },
              kind: { en: v.kind, ar: v.kind },
              requesterId: user.id,
              designerId: employees.find((e) => e.dept === 'marketing')?.id ?? user.id,
              campaignId: v.campaignId,
              priority: v.priority,
              status: 'open',
              dueDate: new Date(v.dueDate).toISOString()
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />
      <FormDialog
        key={`edit-design-${editing?.id ?? 'none'}`}
        schema={designRequestSchema}
        serverError={updateRequest.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('crmForms.design.editTitle')}
        description={editing?.code}
        submitLabel={t('common.save')}
        busy={updateRequest.isPending}
        initial={
          editing
            ? {
                title: f.l(editing.title),
                kind: f.l(editing.kind),
                campaignId: editing.campaignId,
                priority: editing.priority,
                dueDate: editing.dueDate.slice(0, 10)
              }
            : undefined
        }
        fields={designFields}
        onSubmit={(v) =>
          editing &&
          updateRequest.mutate(
            { id: editing.id, ...v, dueDate: new Date(v.dueDate).toISOString() },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <ConfirmDialog
        open={withdrawing !== null}
        onClose={() => setWithdrawing(null)}
        title={t('crmForms.design.withdrawTitle', { code: withdrawing?.code ?? '' })}
        description={t('crmForms.design.withdrawBody')}
        confirmLabel={t('crmForms.design.withdraw')}
        onConfirm={() =>
          withdrawing &&
          cancelRequest.mutate(
            { id: withdrawing.id },
            {
              onSuccess: () => {
                toast.success(t('crmForms.design.withdrawn'));
                setWithdrawing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}

export function WebsiteSeoPage() {
  return (
    <DigitalMarketing screen="seo">
      <WebsiteSeo />
    </DigitalMarketing>
  );
}

function WebsiteSeo() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<SeoKeyword>();
  const { data, isLoading, isError, refetch } = useSeoKeywords();
  const rows = data ?? [];
  const details = useOpenRecord(data, byId);
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);

  const columns = useMemo<ColumnDef<SeoKeyword>[]>(
    () => [
      k.text('keyword', t('seo.col.keyword'), (r) => f.l(r.keyword), true),
      k.text('page', t('seo.col.page'), (r) => r.page),
      k.number('position', t('seo.col.position'), (r) => r.position),
      {
        id: 'change',
        accessorFn: (r) => r.previous - r.position,
        header: t('seo.col.change'),
        meta: { label: t('seo.col.change'), align: 'end' },
        cell: ({ getValue }) => {
          const v = getValue<number>();
          return (
            <span className={v > 0 ? 'text-success' : v < 0 ? 'text-danger' : 'text-fg-subtle'}>
              {v > 0 ? '+' : ''}
              {f.number(v)}
            </span>
          );
        }
      },
      k.number('volume', t('seo.col.volume'), (r) => r.volume),
      k.number('clicks', t('seo.col.clicks'), (r) => r.clicks)
    ],

    [k, f, t]
  );

  return (
    <div className={page}>
      <PageHeader title={t('seo.title')} description={t('seo.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('seo.tracked'), value: f.number(rows.length) },
          { label: t('seo.top10'), value: f.number(rows.filter((r) => r.position <= 10).length) },
          {
            label: t('seo.avgPosition'),
            value: f.number(rows.length ? rows.reduce((s, r) => s + r.position, 0) / rows.length : 0, {
              maximumFractionDigits: 1
            })
          },
          { label: t('seo.col.clicks'), value: f.number(clicks) }
        ]}
      />

      <DataTable<SeoKeyword>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="seo-keywords"
        exportTitle={t('seo.title')}
        canExport={can('marketing', 'export')}
        searchPlaceholder={t('seo.search')}
        initialSorting={[{ id: 'position', desc: false }]}
        onRowClick={details.open}
        emptyState={<EmptyState icon={GlobeIcon} title={t('seo.emptyTitle')} />}
      />
      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          size="md"
          title={f.l(details.record.keyword)}
          subtitle={details.record.page}
          fields={[
            { label: t('seo.col.position'), value: f.number(details.record.position) },
            { label: t('recSales.previousPosition'), value: f.number(details.record.previous) },
            { label: t('seo.col.change'), value: f.number(details.record.previous - details.record.position) },
            { label: t('seo.col.volume'), value: f.number(details.record.volume) },
            { label: t('seo.col.clicks'), value: f.number(details.record.clicks) },
            { label: t('seo.col.page'), value: details.record.page }
          ]}
        />
      )}
    </div>
  );
}

export function MarketingAnalyticsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<CampaignRow>();
  const { data, isLoading, isError, refetch } = useCampaigns();
  const rows = useMemo(() => data ?? [], [data]);
  const money = (v: number) => f.money(v, { compact: true });
  const spent = rows.reduce((s, c) => s + c.spent, 0);
  const revenue = rows.reduce((s, c) => s + c.revenue, 0);
  const leads = rows.reduce((s, c) => s + c.leads, 0);
  const won = rows.reduce((s, c) => s + c.won, 0);
  const metricColumns = useCampaignMetricColumns();
  const totalCpl = costPerLead({ spent, leads });
  const details = useOpenRecord(data, byId);
  // The charts are per channel: campaigns on the same channel (e.g. two Social campaigns) are added together.
  const byChannel = useMemo(() => {
    const totals = new Map<string, { name: string; leads: number; revenue: number }>();
    rows.forEach((c) => {
      const name = f.l(c.channel);
      const entry = totals.get(name) ?? { name, leads: 0, revenue: 0 };
      entry.leads += c.leads;
      entry.revenue += c.revenue;
      totals.set(name, entry);
    });
    return [...totals.values()];
  }, [rows, f]);

  const columns = useMemo<ColumnDef<CampaignRow>[]>(
    () => [
      k.code(t('campaigns.col.code'), (r) => r.id),
      k.text('name', t('campaigns.col.name'), (r) => f.l(r.name), true),
      k.number('leads', t('campaigns.col.leads'), (r) => r.leads),
      k.number('clients', t('campaigns.col.clients'), (r) => r.clients),
      k.number('quotes', t('analytics.col.quotes'), (r) => r.quotes),
      k.number('won', t('analytics.col.won'), (r) => r.won),
      k.money('revenue', t('campaigns.col.revenue'), (r) => r.revenue),
      k.money('spent', t('campaigns.col.spent'), (r) => r.spent),
      metricColumns.cpl,
      metricColumns.roi
    ],

    [k, f, t, metricColumns]
  );

  return (
    <div className={page}>
      <PageHeader title={t('analytics.title')} description={t('analytics.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('campaigns.col.leads'), value: f.number(leads), to: '/sales/leads' },
          {
            label: t('campaigns.cpl'),
            value: totalCpl === undefined ? t('campaigns.metrics.insufficient') : money(totalCpl)
          },
          { label: t('analytics.attributed'), value: money(revenue), sub: t('analytics.attributedSub') },
          {
            label: t('analytics.leadToWon'),
            value: f.percent(leads ? (won / leads) * 100 : 0, 1),
            // Won deals (handed over included) that came from a campaign: the deals this rate counts.
            to: '/sales/pipeline?stage=won&campaign=any'
          }
        ]}
      />

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[320px] rounded-xl" />
          <Skeleton className="h-[320px] rounded-xl" />
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={ChartColumnIcon} title={t('analytics.emptyTitle')} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title={t('analytics.leadsByCampaign')} />
            <SimpleBarChart
              data={byChannel.map((c) => ({ name: c.name, value: c.leads, color: 'var(--color-chart-pink)' }))}
              format={(v) => f.number(v)}
              label={t('campaigns.col.leads')}
            />
          </Card>
          <Card>
            <CardHeader title={t('analytics.revenueByCampaign')} />
            <SimpleBarChart
              data={byChannel.map((c) => ({ name: c.name, value: c.revenue }))}
              format={money}
              label={t('campaigns.col.revenue')}
            />
          </Card>
        </div>
      )}
      <DataTable<CampaignRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['name']}
        exportName="marketing-attribution"
        onRowClick={details.open}
        exportTitle={t('analytics.title')}
        canExport={can('marketing', 'export')}
        searchPlaceholder={t('campaigns.search')}
        emptyState={<EmptyState icon={ChartColumnIcon} title={t('analytics.emptyTitle')} />}
      />
      {details.record && <CampaignDetails campaign={details.record} onClose={details.close} linkToCampaigns />}
    </div>
  );
}
