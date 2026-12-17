import { useEffect, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  ArrowLeftIcon,
  CheckIcon,
  CircleCheckIcon,
  FileOutputIcon,
  HistoryIcon,
  LayersIcon,
  PackagePlusIcon,
  PencilLineIcon,
  SaveIcon,
  SendIcon,
  TriangleAlertIcon,
  XIcon
} from 'lucide-react';
import type { BoqItem, SystemId } from '../../../types/domain';

import { systems } from '../../../config/systems';

import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { buildChain, routeForStep } from '../../../utils/workflow';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { HandoverBanner } from '../../../components/ui/HandoverBanner';
import { LinkedChain } from '../../../components/ui/LinkedChain';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { errorText } from '../../../lib/api/errorText';
import { boqTotals } from '../../../utils/boq';
import { isBoqMaker } from '../../../utils/makerChecker';
import { rejectBoqSchema } from '../schemas';
import { Popover, MenuItem, MenuLabel } from '../../../components/ui/Popover';
import { ForbiddenPage } from '../../system/routes/ForbiddenPage';

import type { BoqDocument } from '../../../data/boq';
import { useBoqDocument, useSaveBoq } from '../api';
import { useBoq } from '../hooks/useBoq';
import { BoqSystemGroup } from '../components/BoqSystemGroup';
import { BoqSummary } from '../components/BoqSummary';
import { CatalogDialog } from '../components/CatalogDialog';
import { useCommand } from '../../../lib/api/useCommand';
import { presalesRepository } from '../../../features/presales/repository';
import { useClientById, useEmployeeById, useSettings, useWorkflowCaseList } from '../../../hooks/useLookups';
import { lineMargin } from '../catalogPricing';

export function BoqBuilderPage() {
  const workflowCases = useWorkflowCaseList();
  const clientById = useClientById();
  const settings = useSettings();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, canNav, canSeeCost, ownDataOnly, user } = usePermission();
  const { code } = useParams({ strict: false }) as { code?: string };
  const { data: doc, isLoading, isError, refetch } = useBoqDocument(code);
  const save = useSaveBoq();
  const submit = useCommand(presalesRepository.submitBoq, (next: BoqDocument) => ({
    code: next.code,
    doc: next
  }));
  const generate = useCommand(presalesRepository.generateQuotation, (code: string) => ({ code }));
  const reopen = useCommand(presalesRepository.reopenBoq);
  const [reopening, setReopening] = useState(false);
  const approve = useCommand(presalesRepository.approveBoq, (code: string) => ({ code }));
  const reject = useCommand(presalesRepository.rejectBoq, ({ code, reason }: { code: string; reason: string }) => ({
    code,
    reason
  }));
  const [rejecting, setRejecting] = useState(false);
  // Reports link here with ?history=1 to open the version history.
  const { history: openHistory } = useSearch({ strict: false }) as { history?: number };
  const [showHistory, setShowHistory] = useState(openHistory === 1);
  const boq = useBoq(doc);
  const [catalogFor, setCatalogFor] = useState<SystemId | 'all' | null>(null);
  const [pendingRemove, setPendingRemove] = useState<BoqItem | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const status = doc?.status ?? 'draft';
  /** Draft and rejected BOQs can change; a rejected one reopens as a new draft version when saved. */
  const editable = can('presales', 'edit') && (status === 'draft' || status === 'rejected');
  /** BOQ approval sits with Technical (Technical Manager), plus CEO and GM. */
  const canApprove = can('technical', 'approve');
  const workflow = workflowCases.find((w) => w.id === doc?.workflowId);

  useBlocker({
    shouldBlockFn: () => (boq.dirty ? !window.confirm(t('boq.unsavedConfirm')) : false),
    enableBeforeUnload: () => boq.dirty
  });

  const current = (d: BoqDocument): BoqDocument => ({
    ...d,
    items: boq.items,
    costs: boq.costs,
    discount: boq.discount,
    serviceMargin: boq.serviceMargin
  });

  const handleSave = () => {
    if (!doc) return;
    save.mutate(current(doc), {
      onSuccess: () => {
        boq.setDirty(false);
        toast.success(t('boq.saved', { code: doc.code }));
      },
      onError: (error) => toast.error(errorText(t, error))
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (editable && doc) handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (isError)
    return (
      <div className="p-8">
        <ErrorState onRetry={() => void refetch()} />
      </div>
    );
  if (isLoading || !doc) {
    return (
      <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6 lg:p-8">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-12 rounded-xl" />
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-64 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-[520px] rounded-xl" />
        </div>
      </div>
    );
  }

  if (ownDataOnly && doc.ownerId !== user.id) return <ForbiddenPage />;

  const client = clientById(doc.clientId);
  const missingSystems = systems.filter((s) => !boq.groups.some((g) => g.system === s.id));
  const noEditReason = !can('presales', 'edit')
    ? t('common.noPermission')
    : status === 'submitted'
      ? t('boq.lockedSubmitted')
      : status !== 'draft' && status !== 'rejected'
        ? t('boq.lockedApproved')
        : undefined;
  const approvalReason = !canApprove ? t('boq.onlyTechnical') : undefined;
  /** Returning a BOQ you edited is fine; approving it needs someone else. */
  const ownReason = approvalReason ?? (isBoqMaker(doc, user.id) ? t('boq.blocked.ownBoq') : undefined);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <Link to="/presales/boq" className="inline-flex items-center gap-1.5 text-[13px] text-fg-subtle hover:text-fg">
        <ArrowLeftIcon className="size-3.5 rtl:rotate-180" />
        {t('boqList.back')}
      </Link>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-fg-subtle">{doc.code}</span>
            <Badge>v{f.number(doc.version)}</Badge>
            <StatusBadge status={status} />
            {boq.dirty && (
              <Badge tone="warning" dot>
                {t('boq.unsaved')}
              </Badge>
            )}
          </div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-[22px]">{f.l(doc.title)}</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {f.l(client?.name)} ·{' '}
            {t('boq.lineCount', { n: f.number(boq.totals.lineCount), s: f.number(boq.groups.length) })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            icon={<SaveIcon />}
            loading={save.isPending}
            onClick={handleSave}
            disabledReason={!editable ? noEditReason : !boq.dirty ? t('boq.nothingToSave') : undefined}
          >
            {t('boq.save')}
          </Button>
          <Button
            size="sm"
            icon={<SendIcon />}
            loading={submit.isPending}
            onClick={() => setConfirmSubmit(true)}
            disabledReason={!editable ? noEditReason : boq.items.length === 0 ? t('boq.noLines') : undefined}
          >
            {t('boq.submit')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<HistoryIcon />}
            onClick={() => setShowHistory(true)}
            disabledReason={doc.history.length === 0 ? t('boq.history.none') : undefined}
          >
            {t('boq.history.button', { n: f.number(doc.history.length) })}
          </Button>
          {status === 'quoted' && can('presales', 'edit') && (
            <Button size="sm" icon={<PencilLineIcon />} loading={reopen.isPending} onClick={() => setReopening(true)}>
              {t('boq.reopen.action')}
            </Button>
          )}
          {status === 'submitted' && (
            <>
              <Button size="sm" icon={<XIcon />} disabledReason={approvalReason} onClick={() => setRejecting(true)}>
                {t('boq.reject')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<CheckIcon />}
                loading={approve.isPending}
                disabledReason={ownReason}
                onClick={() =>
                  approve.mutate(doc.code, {
                    onSuccess: () => toast.success(t('boq.approvedToast', { code: doc.code })),
                    onError: (error) => toast.error(errorText(t, error))
                  })
                }
              >
                {t('boq.approve')}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant={status === 'approved' ? 'primary' : 'secondary'}
            icon={<FileOutputIcon />}
            loading={generate.isPending}
            disabledReason={
              status === 'quoted'
                ? t('boq.alreadyQuoted')
                : status !== 'approved'
                  ? t('boq.needsApproval')
                  : !can('sales', 'create') && !can('presales', 'create')
                    ? t('common.noPermission')
                    : undefined
            }
            onClick={() =>
              generate.mutate(doc.code, {
                onSuccess: (q) =>
                  toast.success(t('boq.quoteCreated', { code: q.code }), {
                    description: t('boq.quoteCreatedBody'),
                    action: canNav('quotations')
                      ? { label: t('boq.openQuotations'), onClick: () => navigate({ to: '/sales/quotations' }) }
                      : undefined
                  }),
                onError: (error) => toast.error(errorText(t, error))
              })
            }
          >
            {t('boq.generateQuote')}
          </Button>
        </div>
      </div>

      {status === 'rejected' && doc.rejectionReason && (
        <div className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-[13px]">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-danger" />
          <div className="min-w-0">
            <p className="font-medium text-danger">
              {t('boq.rejectedBy', { name: f.l(employeeById(doc.rejectedBy)?.name) })}
            </p>
            <p className="mt-0.5 text-fg">{doc.rejectionReason}</p>
            <p className="mt-1 text-xs text-fg-muted">{t('boq.rejectedHint')}</p>
          </div>
        </div>
      )}
      {(status === 'approved' || status === 'quoted') && doc.approvedBy && (
        <div className="flex items-center gap-2.5 rounded-xl border border-success/30 bg-success-soft px-4 py-2.5 text-[13px]">
          <CircleCheckIcon className="size-4 shrink-0 text-success" />
          <span>
            {t('boq.approvedBy', { name: f.l(employeeById(doc.approvedBy)?.name) })}
            {doc.approvedAt && <span className="text-fg-muted"> · {f.date(doc.approvedAt)}</span>}
          </span>
        </div>
      )}

      <HandoverBanner
        fromDept="presales"
        fromStep={t('boq.fromSurvey')}
        code={doc.surveyCode}
        by={f.l(employeeById(doc.surveyBy)?.name)}
        date={doc.surveyDate}
        // Opens this BOQ's own survey (filtered to it); its details link back to the BOQ.
        onView={() => navigate({ to: '/presales/surveys', search: { survey: doc.surveyCode } })}
      />

      {workflow && (
        <div className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
          <p className="mb-2 text-xs font-medium text-fg-subtle">{t('boq.linkedRecords')}</p>
          <LinkedChain
            links={buildChain(workflow, f.l)
              .slice(0, 7)
              .map((c) => ({ ...c, onClick: () => navigate({ to: routeForStep(c.index, workflow.clientId) }) }))}
          />
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              icon={<PackagePlusIcon />}
              onClick={() => setCatalogFor('all')}
              disabledReason={!editable ? noEditReason : undefined}
            >
              {t('boq.addFromCatalog')}
            </Button>
            <Popover
              align="start"
              className="w-64"
              trigger={({ toggle, open }) => (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<LayersIcon />}
                  onClick={toggle}
                  aria-expanded={open}
                  disabledReason={
                    !editable ? noEditReason : missingSystems.length === 0 ? t('boq.allSystemsAdded') : undefined
                  }
                >
                  {t('boq.addSystem')}
                </Button>
              )}
            >
              {(close) => (
                <>
                  <MenuLabel>{t('boq.systemsLabel')}</MenuLabel>
                  {missingSystems.map((s) => {
                    const Icon = s.icon;
                    return (
                      <MenuItem
                        key={s.id}
                        icon={<Icon />}
                        onClick={() => {
                          boq.addSystem(s.id);
                          close();
                        }}
                      >
                        {f.l(s.label)}
                      </MenuItem>
                    );
                  })}
                </>
              )}
            </Popover>
            <p className="ms-auto hidden text-xs text-fg-subtle md:block">{t('boq.saveHint')}</p>
          </div>

          {boq.groups.map((g) => (
            <BoqSystemGroup
              key={g.system}
              system={g.system}
              items={g.items}
              totals={boq.totals.bySystem.find((s) => s.system === g.system)}
              editable={editable}
              showCost={canSeeCost}
              onUpdate={boq.updateItem}
              onRemove={setPendingRemove}
              onAddFromCatalog={setCatalogFor}
              onAddBlank={boq.addBlank}
            />
          ))}
        </div>

        <aside className="xl:sticky xl:top-4">
          <BoqSummary
            boq={boq}
            vat={doc.vat}
            targetMargin={doc.targetMargin}
            editable={editable}
            showCost={canSeeCost}
          />
        </aside>
      </div>

      <CatalogDialog
        open={catalogFor !== null}
        initialSystem={catalogFor ?? 'all'}
        onClose={() => setCatalogFor(null)}
        onPick={(p) => boq.addProduct(p, lineMargin(p, 25, settings.automation.catalogDefaultMargin))}
      />
      <ConfirmDialog
        open={pendingRemove !== null}
        onClose={() => setPendingRemove(null)}
        onConfirm={() => pendingRemove && boq.removeItem(pendingRemove.id)}
        title={t('boq.removeTitle')}
        description={pendingRemove ? t('boq.removeBody', { name: f.l(pendingRemove.name) }) : ''}
        confirmLabel={t('common.remove')}
      />

      <ConfirmDialog
        open={reopening}
        tone="primary"
        onClose={() => setReopening(false)}
        onConfirm={() =>
          reopen.mutate(
            { code: doc.code },
            {
              onSuccess: () => toast.success(t('boq.reopen.done', { code: doc.code })),
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
        title={t('boq.reopen.action')}
        description={t('boq.reopen.body')}
        confirmLabel={t('boq.reopen.action')}
      />
      <ConfirmDialog
        open={confirmSubmit}
        tone="primary"
        onClose={() => setConfirmSubmit(false)}
        onConfirm={() =>
          submit.mutate(current(doc), {
            onSuccess: () => {
              boq.setDirty(false);
              toast.success(t('boq.submittedToast'), { description: t('boq.submittedBody') });
            },
            onError: () => toast.error(t('common.errorTitle'))
          })
        }
        title={t('boq.submitTitle')}
        description={
          canSeeCost ? t('boq.submitBody', { margin: f.percent(boq.totals.margin, 1) }) : t('boq.submittedBody')
        }
        confirmLabel={t('boq.submit')}
      />
      <FormDialog
        schema={rejectBoqSchema}
        serverError={reject.error}
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={t('boq.rejectTitle')}
        description={doc.code}
        submitLabel={t('boq.reject')}
        busy={reject.isPending}
        fields={[{ name: 'reason', label: t('boq.rejectReason'), type: 'textarea', required: true }]}
        onSubmit={({ reason }) =>
          reject.mutate(
            { code: doc.code, reason },
            {
              onSuccess: () => {
                toast.success(t('boq.rejectedToast', { code: doc.code }));
                setRejecting(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <Dialog
        open={showHistory}
        onClose={() => setShowHistory(false)}
        title={t('boq.history.title')}
        description={`${doc.code} · v${f.number(doc.version)}`}
      >
        <ol className="divide-y divide-line rounded-lg border border-line text-[13px]">
          {doc.history.map((v) => {
            const totals = boqTotals({ ...doc, ...v });
            // The Technical Manager's return of this version: who, when and why.
            const rejection = doc.rejections?.find((r) => r.version === v.version);
            return (
              <li key={v.version} className="space-y-1 px-3 py-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="font-medium">v{f.number(v.version)}</span>
                    <span className="text-fg-muted">
                      {' '}
                      · {t('boq.history.lines', { n: f.number(v.items.length) })} ·{' '}
                      {t('boq.history.replaced', { date: f.date(v.replacedAt) })}
                      {v.replacedBy && ` · ${f.l(employeeById(v.replacedBy)?.name)}`}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <StatusBadge status={v.status} />
                    <span className="tabular-nums">{f.money(totals.net)}</span>
                  </span>
                </div>
                {v.status === 'rejected' && (
                  <p className="rounded-md bg-danger-soft px-2 py-1 text-xs text-danger">
                    {rejection
                      ? t('boq.history.rejectedBy', {
                          name: f.l(employeeById(rejection.by)?.name) || rejection.by,
                          date: f.date(rejection.at),
                          reason: rejection.reason
                        })
                      : t('boq.history.reasonMissing')}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </Dialog>
    </div>
  );
}
