import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { CreditCardIcon, FileSignatureIcon, FolderKanbanIcon, RocketIcon, SendIcon } from 'lucide-react';
import type { PublicLinkSummary } from '../../../types/portal';
import type { Contract, ProjectHandoff } from '../../../types/records';

import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useContracts, useProjectHandoffs } from '../../handoff/api';
import { useCommand } from '../../../lib/api/useCommand';
import { salesRepository } from '../../../features/sales/repository';
import { useInvoices, usePayments } from '../../backoffice/api';
import { errorText } from '../../../lib/api/errorText';
import { ContractSigningPanel } from '../components/ContractSigningPanel';
import { gateReason } from '../gateReason';
import { SentLinkDialog } from '../components/SentLinkDialog';
import { linkReadyText } from '../linkReadyText';
import { HandoffDetails } from '../components/HandoffDetails';
import { RecordLinks } from '../../../components/ui/RecordLinks';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { useProjectList } from '../../../hooks/useLookups';
import { splitByPercent } from '../../../utils/money';

const contractId = (c: Contract) => c.id;
const contractKeys = (c: Contract) => [c.code];
const handoffId = (h: ProjectHandoff) => h.id;
const handoffKeys = (h: ProjectHandoff) => [h.code];

type TabId = 'contracts' | 'handoffs';

export function ContractsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, canNav, ownDataOnly } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<Contract>();
  const h = useColumnKit<ProjectHandoff>();
  const { data, isLoading, isError, refetch } = useContracts();
  const projects = useProjectHandoffs();
  const [tab, setTab] = useState<TabId>('contracts');
  const [converting, setConverting] = useState<Contract | null>(null);
  const sendLink = useCommand(salesRepository.sendContractLink, (v: { id: string; kind: 'sign' | 'pay' }) => ({
    ...v
  }));
  const [sentLink, setSentLink] = useState<PublicLinkSummary | null>(null);
  const invoices = useInvoices();
  const payments = usePayments();
  const toProject = useCommand(salesRepository.convertToProject, (id: string) => ({ id }));
  const rows = useMemo(() => (data ?? []).filter(inScope), [data, inScope]);
  /** Read from the list each render so the gate refreshes as pages are signed and payments verified. */
  const contractDetails = useOpenRecord(data ? rows : undefined, contractId, { keys: contractKeys });
  const detail = contractDetails.record;
  const handoffs = useMemo(() => (projects.data ?? []).filter(inScope), [projects.data, inScope]);
  const handoffDetails = useOpenRecord(projects.data ? handoffs : undefined, handoffId, {
    keys: handoffKeys,
    param: 'handoff'
  });
  const recordLinks = useRecordLinks();
  const projectList = useProjectList();
  const projectLink = (code: string | undefined) => {
    const project = code ? projectList.find((x) => x.code === code) : undefined;
    return project ? `/projects/${project.id}` : undefined;
  };
  const canEdit = can('sales', 'edit');
  const noAccess = t('common.noPermission');

  const columns = useMemo<ColumnDef<Contract>[]>(
    () => [
      k.code(t('contracts.col.code'), (r) => r.code),
      k.client(t('contracts.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.text('title', t('contracts.col.title'), (r) => f.l(r.title)),
      k.code(t('contracts.col.quotation'), (r) => r.quotationCode, 'quotation'),
      k.money('value', t('contracts.col.value'), (r) => r.value),
      k.status('status', t('contracts.col.status'), (r) => r.status),
      k.label(
        'gate',
        t('contracts.col.gate'),
        (r) => (r.status === 'converted' ? 'converted' : r.gate?.ready ? 'ready' : 'blocked'),
        (r) =>
          r.status === 'converted'
            ? t('status.converted')
            : r.gate
              ? t('contracts.gate.short', {
                  n: f.number(r.gate.pagesSigned),
                  total: f.number(r.gate.pagesTotal),
                  pay: r.gate.firstPaymentVerified ? '✓' : '✗'
                })
              : '—'
      ),
      k.date('signed', t('contracts.col.signed'), (r) => r.signedAt),
      k.code(t('contracts.col.project'), (r) => r.projectCode ?? '—', 'project'),
      k.employee('owner', t('contracts.col.owner'), (r) => r.ownerId),
      k.actions((r) =>
        r.status === 'draft' || r.status === 'signaturePending' ? (
          <Button
            size="xs"
            icon={<SendIcon />}
            loading={sendLink.pendingInputs.some((v) => v.id === r.id)}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() => send(r.id, 'sign')}
          >
            {t('links.sendSign')}
          </Button>
        ) : r.status === 'signed' && r.gate && !r.gate.firstPaymentVerified ? (
          <Button
            size="xs"
            icon={<CreditCardIcon />}
            loading={sendLink.pendingInputs.some((v) => v.id === r.id)}
            disabledReason={canEdit ? undefined : noAccess}
            onClick={() => send(r.id, 'pay')}
          >
            {t('links.sendPay')}
          </Button>
        ) : r.status === 'signed' ? (
          <Button
            size="xs"
            variant="primary"
            icon={<RocketIcon />}
            disabledReason={!canEdit ? noAccess : gateReason(r.gate) ? t(gateReason(r.gate) ?? '') : undefined}
            onClick={() => setConverting(r)}
          >
            {t('contracts.convert')}
          </Button>
        ) : null
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit, sendLink.pendingInputs]
  );

  const handoffColumns = useMemo<ColumnDef<ProjectHandoff>[]>(
    () => [
      h.code(t('contracts.col.project'), (r) => r.code),
      h.client(t('contracts.col.client'), (r) => r.clientId),
      h.clientPhone((r) => r.clientId),
      h.text('title', t('contracts.col.title'), (r) => f.l(r.title)),
      h.code(t('contracts.col.code'), (r) => r.contractCode, 'contract'),
      h.code(t('contracts.col.boq'), (r) => r.boqCode, 'boq'),
      h.systems(t('leads.col.systems'), (r) => r.systems),
      h.number('lines', t('contracts.col.lines'), (r) => r.boqItems.length),
      h.money('value', t('contracts.col.value'), (r) => r.value),
      h.status('status', t('contracts.col.status'), (r) => r.status),
      h.date('created', t('contracts.col.created'), (r) => r.createdAt)
    ],

    [h, f, t]
  );

  const sum = (s: string) => rows.filter((c) => c.status === s).reduce((v, c) => v + c.value, 0);
  const count = (s: string) => f.number(rows.filter((c) => c.status === s).length);
  const done = { onError: (error: unknown) => toast.error(errorText(t, error)) };
  function send(id: string, kind: 'sign' | 'pay') {
    sendLink.mutate(
      { id, kind },
      {
        ...done,
        onSuccess: (link) => {
          toast.success(linkReadyText(t, link));
          setSentLink(link);
        }
      }
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('contracts.title')}
        description={ownDataOnly ? t('contracts.subtitleOwn') : t('contracts.subtitle')}
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('status.draft'),
            value: f.money(sum('draft'), { compact: true }),
            sub: t('contracts.count', { n: count('draft') })
          },
          {
            label: t('status.signed'),
            value: f.money(sum('signed'), { compact: true }),
            sub: t('contracts.readyToConvert', { n: count('signed') })
          },
          {
            label: t('status.converted'),
            value: f.money(sum('converted'), { compact: true }),
            sub: t('contracts.count', { n: count('converted') })
          },
          { label: t('contracts.handoffs'), value: f.number(handoffs.length), sub: t('contracts.handoffsSub') }
        ]}
      />

      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'contracts', label: t('contracts.tabContracts'), count: rows.length },
          { id: 'handoffs', label: t('contracts.tabHandoffs'), count: handoffs.length }
        ]}
      />

      {tab === 'contracts' ? (
        <DataTable<Contract>
          data={rows}
          columns={columns}
          getRowId={(r) => r.id}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          pinned={['code']}
          importEntity="salesContracts"
          exportName="contracts"
          exportTitle={t('contracts.title')}
          canExport={can('sales', 'export')}
          searchPlaceholder={t('contracts.search')}
          onRowClick={(r) => {
            // Customers sign and pay outside this screen: opening a contract always shows its latest gate.
            contractDetails.open(r);
            void refetch();
            void invoices.refetch();
            void payments.refetch();
          }}
          filters={[
            {
              columnId: 'status',
              label: t('contracts.col.status'),
              options: (['draft', 'signaturePending', 'signed', 'converted'] as const).map((s) => ({
                value: s,
                label: t(`status.${s}`)
              }))
            }
          ]}
          emptyState={
            <EmptyState
              icon={FileSignatureIcon}
              title={t('contracts.emptyTitle')}
              description={t('contracts.emptyBody')}
            />
          }
        />
      ) : (
        <DataTable<ProjectHandoff>
          data={handoffs}
          columns={handoffColumns}
          getRowId={(r) => r.id}
          isLoading={projects.isLoading}
          isError={projects.isError}
          onRetry={() => void projects.refetch()}
          pinned={['code']}
          exportName="project-handoffs"
          exportTitle={t('contracts.tabHandoffs')}
          canExport={can('sales', 'export')}
          searchPlaceholder={t('contracts.search')}
          onRowClick={handoffDetails.open}
          emptyState={
            <EmptyState
              icon={FolderKanbanIcon}
              title={t('contracts.handoffsEmpty')}
              description={t('contracts.handoffsEmptyBody')}
            />
          }
        />
      )}

      <ConfirmDialog
        open={converting !== null}
        tone="primary"
        onClose={() => setConverting(null)}
        title={t('contracts.convertTitle')}
        description={converting ? t('contracts.convertBody', { code: converting.code }) : ''}
        confirmLabel={t('contracts.convert')}
        onConfirm={() =>
          converting &&
          toProject.mutate(converting.id, {
            ...done,
            onSuccess: (p) =>
              toast.success(t('contracts.convertedToast', { code: p.code }), {
                description: t('contracts.convertedBody'),
                action: canNav('projects')
                  ? {
                      label: t('contracts.register'),
                      onClick: () => navigate({ to: '/projects/new', search: { handoff: p.id } })
                    }
                  : { label: t('pipeline.openWorkflow'), onClick: () => navigate({ to: '/workflow' }) }
              })
          })
        }
      />

      <Dialog
        open={detail !== null}
        onClose={contractDetails.close}
        title={detail?.code ?? ''}
        description={detail ? f.l(detail.title) : undefined}
      >
        {detail && (
          <div className="space-y-3 text-[13px]">
            <ContractSigningPanel
              contract={detail}
              invoices={invoices.data ?? []}
              payments={payments.data ?? []}
              canEdit={canEdit}
              onShowLink={setSentLink}
              onCreateProject={() => setConverting(detail)}
            />
            <p className="text-xs text-fg-subtle">{t('contracts.paymentTerms')}</p>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {detail.milestones.map((m, i, all) => (
                <li key={m.label.en} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-fg-muted">
                    {f.l(m.label)} · {f.percent(m.percent)}
                  </span>
                  <span className="tabular-nums">
                    {f.money(
                      splitByPercent(
                        detail.total,
                        all.map((x) => x.percent)
                      )[i]
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between font-semibold">
              <span>{t('quotes.total')}</span>
              <span className="tabular-nums">{f.money(detail.total)}</span>
            </div>
            <RecordLinks
              onNavigate={contractDetails.close}
              links={recordLinks([
                { nav: 'clients', label: t('recSales.client'), to: `/clients/${detail.clientId}` },
                {
                  nav: 'quotations',
                  label: `${t('recSales.quotation')} ${detail.quotationCode}`,
                  to: `/sales/quotations?open=${detail.quotationId}`
                },
                {
                  nav: 'pipeline',
                  label: t('recSales.deal'),
                  to: detail.dealId && `/sales/pipeline?open=${detail.dealId}`
                },
                {
                  nav: 'projects',
                  label: `${t('recSales.project')} ${detail.projectCode ?? ''}`,
                  to: projectLink(detail.projectCode)
                }
              ])}
            />
          </div>
        )}
      </Dialog>
      {handoffDetails.record && (
        <HandoffDetails
          handoff={handoffDetails.record}
          onClose={handoffDetails.close}
          contractId={rows.find((c) => c.code === handoffDetails.record?.contractCode)?.id}
          projectTo={projectLink(handoffDetails.record.code)}
        />
      )}
      <SentLinkDialog link={sentLink} onClose={() => setSentLink(null)} />
    </div>
  );
}
