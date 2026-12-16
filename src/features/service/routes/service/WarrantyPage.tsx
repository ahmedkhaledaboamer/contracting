import { useState, useEffect } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SearchIcon, ScanBarcodeIcon, ShieldCheckIcon, FileWarningIcon, PrinterIcon } from 'lucide-react';
import type { DeviceRecord, WarrantyClaim } from '../../../../types/backoffice';
import { errorText } from '../../../../lib/api/errorText';
import { warrantyTermsOf, warrantyStatusOf, warrantyTone } from '../../warranty';
import { localToday, remainingDays } from '../../amcTerms';
import { systemById } from '../../../../config/systems';
import { ReplaceDeviceButton } from '../../components/ReplaceDevice';
import { RegisterDeviceButton } from '../../components/RegisterDeviceButton';
import { TableImportButton } from '../../../migration/components/TableImportButton';
import { usePermission } from '../../../../hooks/usePermission';
import { useFormat } from '../../../../lib/format';
import { printLabel } from '../../../../lib/printLabel';
import { Badge } from '../../../../components/ui/Badge';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { Input } from '../../../../components/ui/Input';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useDevices, useAmc, useTickets } from '../../../backoffice/api';
import { useCommand } from '../../../../lib/api/useCommand';
import { serviceRepository } from '../../repository';
import { useProjectList, useClientById, useEmployeeById } from '../../../../hooks/useLookups';
import { warrantyClaimSchema, claimDecisionSchema } from '../../schemas';
import { useDrilldownSearch } from '../../../../hooks/useDrilldownSearch';
import { parseServiceLookupSearch } from '../../../../lib/drilldownSearch';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { useRecordParam } from '../../../../hooks/useRecordParam';
import { useRemainingText, useRelatedLinks } from './shared';

export function WarrantyPage() {
  const allProjects = useProjectList();
  const clientById = useClientById();
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const remaining = useRemainingText();
  const drill = useDrilldownSearch(parseServiceLookupSearch);
  const { data, isLoading, isError, refetch } = useDevices();
  const amcs = useAmc();
  const tickets = useTickets();
  const employeeById = useEmployeeById();
  const { can, role } = usePermission();
  const raise = useCommand(serviceRepository.createWarrantyClaim);
  const decide = useCommand(serviceRepository.decideWarrantyClaim);
  const [claiming, setClaiming] = useState<DeviceRecord | null>(null);
  const [deciding, setDeciding] = useState<{ serial: string; claim: WarrantyClaim } | null>(null);
  const [query, setQuery] = useState(drill.search.q ?? '');
  const today = localToday();
  const canEdit = can('maintenance', 'edit');
  const deviceTickets = (serial: string) =>
    (tickets.data ?? []).filter((x) => x.serial === serial && x.status !== 'closed');
  const related = useRelatedLinks();
  // `?open=<serial>` opens a device's warranty; `?open=<project id or code>` opens the project's warranty (reminders).
  const [openId, setOpen] = useRecordParam();
  const openDevice = openId ? (data ?? []).find((d) => d.serial === openId) : undefined;
  const openProject = openId && !openDevice ? allProjects.find((p) => p.id === openId || p.code === openId) : undefined;
  const missing = Boolean(openId && data && allProjects.length > 0 && !openDevice && !openProject);
  useEffect(() => {
    if (!missing) return;
    toast.error(t('records.notFound'), { id: 'record-not-found' });
    setOpen(null);
  }, [missing, setOpen, t]);
  const closeDetails = () => setOpen(null);
  const busy = claiming !== null || deciding !== null;
  const raiseReason = (d: DeviceRecord) => {
    const days = remainingDays(d.warrantyEnd, today);
    return !canEdit
      ? t('common.noPermission')
      : days < 0 || d.warrantyStart > today
        ? t('svc.rules.notUnderWarranty')
        : (d.claims ?? []).some((c) => c.status === 'submitted')
          ? t('svc.rules.claimOpen')
          : undefined;
  };
  const claimsList = (d: DeviceRecord) => (
    <ul className="space-y-1.5">
      {(d.claims ?? []).map((c) => (
        <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0">
            <span className="font-mono text-xs">{c.code}</span> · {c.issue}
            <span className="block text-xs text-fg-subtle">
              {t('svc.claim.raisedOn', { date: f.date(c.raisedAt) })} ·{' '}
              {f.l(employeeById(c.raisedBy)?.name) || c.raisedBy}
              {c.decisionNote ? ` · ${c.decisionNote}` : ''}
            </span>
          </span>
          <span className="flex items-center gap-2">
            <Badge tone={c.status === 'approved' ? 'success' : c.status === 'rejected' ? 'danger' : 'warning'}>
              {t(`svc.claim.status.${c.status}`)}
            </Badge>
            {c.status === 'submitted' && (
              <Button
                size="xs"
                disabledReason={role === 'maintenanceManager' ? undefined : t('svc.rules.managerOnly')}
                onClick={() => setDeciding({ serial: d.serial, claim: c })}
              >
                {t('svc.claim.decide')}
              </Button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
  const projectLinks = (projectId: string) => {
    const p = allProjects.find((x) => x.id === projectId);
    const amc = (amcs.data ?? []).find((a) => a.projectId === projectId);
    return related([
      p && { label: `${t('svcRep.col.project')}: ${p.code}`, to: `/projects/${encodeURIComponent(p.id)}` },
      p && {
        label: `${t('svc.col.client')}: ${f.l(clientById(p.clientId)?.name)}`,
        to: `/clients/${encodeURIComponent(p.clientId)}`
      },
      amc && { label: `${t('svc.schedule.amc')}: ${amc.code}`, to: `/service/amc?open=${encodeURIComponent(amc.id)}` }
    ]);
  };
  const projectDevices = openProject ? (data ?? []).filter((d) => d.projectId === openProject.id) : [];
  const projectTerms = openProject
    ? projectDevices.length
      ? {
          start: projectDevices[0].warrantyStart,
          end: projectDevices.reduce((max, d) => (d.warrantyEnd > max ? d.warrantyEnd : max), ''),
          source: projectDevices[0].warrantySource
        }
      : warrantyTermsOf(openProject)
    : undefined;
  const q = query.trim().toLowerCase();
  const hits = q
    ? (data ?? [])
        .filter((d) => {
          const p = allProjects.find((x) => x.id === d.projectId);
          return d.serial.toLowerCase().includes(q) || p?.code.toLowerCase().includes(q);
        })
        .slice(0, 12)
    : [];

  return (
    <div className="mx-auto max-w-[900px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('svc.warranty.title')}
        description={t('svc.warranty.subtitle')}
        actions={
          <>
            <TableImportButton entities={['warranties']} />
            <RegisterDeviceButton />
          </>
        }
      />
      <Input
        icon={<SearchIcon />}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('svc.warranty.placeholder')}
        aria-label={t('svc.warranty.placeholder')}
      />
      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : !q ? (
        <Card>
          <EmptyState
            icon={ScanBarcodeIcon}
            title={t('svc.warranty.startTitle')}
            description={t('svc.warranty.example', { serial: data?.[0]?.serial ?? '' })}
          />
        </Card>
      ) : hits.length === 0 ? (
        <Card>
          <EmptyState icon={ScanBarcodeIcon} title={t('svc.warranty.none')} />
        </Card>
      ) : (
        <ul className="space-y-2">
          {hits.map((d) => {
            const p = allProjects.find((x) => x.id === d.projectId);
            const days = remainingDays(d.warrantyEnd, today);
            const amcCover =
              warrantyStatusOf({
                projectId: d.projectId,
                system: d.system,
                device: d,
                amcs: amcs.data ?? [],
                at: today
              }) === 'amc';
            return (
              <Card key={d.serial} className="space-y-3 p-4 text-[13px]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setOpen(d.serial)}
                    className="min-w-0 text-start hover:text-accent"
                  >
                    <p className="font-medium hover:underline">{d.model}</p>
                    <p className="text-xs text-fg-subtle">
                      {f.l(d.name)} · <span className="font-mono">{d.serial}</span>
                    </p>
                    <p className="text-xs text-fg-subtle">
                      {p?.code} · {p ? f.l(clientById(p.clientId)?.name) : ''}
                    </p>
                  </button>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={days < 0 ? 'danger' : days <= 30 ? 'warning' : 'success'} dot>
                      <ShieldCheckIcon className="size-3" />
                      {days >= 0 ? t('svc.warranty.valid') : t('svc.warranty.expired')}
                    </Badge>
                    {amcCover && (
                      <Badge tone={warrantyTone.amc} dot>
                        {t('svc.warrantyStatus.amc')}
                      </Badge>
                    )}
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-5">
                  {(
                    [
                      [t('svc.warranty.start'), f.date(d.warrantyStart)],
                      [t('svc.warranty.end'), f.date(d.warrantyEnd)],
                      [t('svc.warranty.duration'), t('svc.amc.months', { n: f.number(d.warrantyMonths) })],
                      [t('svc.warranty.remaining'), remaining(days)],
                      [t('svc.warranty.source'), t(`svc.warranty.sources.${d.warrantySource}`)]
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-fg-subtle">{label}</dt>
                      <dd className="font-medium text-fg">{value}</dd>
                    </div>
                  ))}
                </dl>
                {(d.claims ?? []).length > 0 && (
                  <div className="space-y-1.5 border-t border-line pt-2">
                    <p className="text-xs text-fg-subtle">{t('svc.claim.list')}</p>
                    {claimsList(d)}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    icon={<FileWarningIcon />}
                    disabledReason={raiseReason(d)}
                    onClick={() => setClaiming(d)}
                  >
                    {t('svc.claim.raise')}
                  </Button>
                </div>
              </Card>
            );
          })}
        </ul>
      )}
      <RecordDetails
        open={openDevice !== undefined && !busy}
        onClose={closeDetails}
        title={openDevice ? `${openDevice.serial} · ${openDevice.model}` : ''}
        subtitle={
          openDevice ? (
            <Badge tone={remainingDays(openDevice.warrantyEnd, today) < 0 ? 'danger' : 'success'} dot>
              {remainingDays(openDevice.warrantyEnd, today) >= 0 ? t('svc.warranty.valid') : t('svc.warranty.expired')}
            </Badge>
          ) : undefined
        }
        fields={
          openDevice
            ? [
                { label: t('svc.device.label'), value: f.l(openDevice.name) },
                { label: t('materials.col.system'), value: f.l(systemById[openDevice.system].label) },
                {
                  label: t('svcRep.col.project'),
                  value: allProjects.find((x) => x.id === openDevice.projectId)?.code ?? openDevice.projectId
                },
                {
                  label: t('svc.col.client'),
                  value: f.l(clientById(allProjects.find((x) => x.id === openDevice.projectId)?.clientId ?? '')?.name)
                },
                { label: t('svc.warranty.start'), value: f.date(openDevice.warrantyStart) },
                { label: t('svc.warranty.end'), value: f.date(openDevice.warrantyEnd) },
                {
                  label: t('svc.warranty.duration'),
                  value: t('svc.amc.months', { n: f.number(openDevice.warrantyMonths) })
                },
                { label: t('svc.warranty.remaining'), value: remaining(remainingDays(openDevice.warrantyEnd, today)) },
                {
                  label: t('svc.warranty.source'),
                  value: t(`svc.warranty.sources.${openDevice.warrantySource}`),
                  full: true
                },
                ...(openDevice.replaces ? [{ label: t('svc.replace.replaces'), value: openDevice.replaces }] : []),
                ...(openDevice.replacedBy
                  ? [
                      {
                        label: t('svc.replace.replacedBy'),
                        value: `${openDevice.replacedBy} · ${openDevice.replacement?.reason ?? ''}`
                      }
                    ]
                  : [])
              ]
            : []
        }
        links={openDevice ? projectLinks(openDevice.projectId) : undefined}
        actions={
          openDevice ? (
            <>
              <Button
                size="sm"
                icon={<PrinterIcon />}
                onClick={() => printLabel(openDevice.serial, f.l(openDevice.name), i18n.dir() === 'rtl')}
              >
                {t('scan.printLabel')}
              </Button>
              <Button
                size="sm"
                icon={<FileWarningIcon />}
                disabledReason={raiseReason(openDevice)}
                onClick={() => setClaiming(openDevice)}
              >
                {t('svc.claim.raise')}
              </Button>
              <ReplaceDeviceButton device={openDevice} />
            </>
          ) : undefined
        }
      >
        {openDevice && (
          <>
            <section>
              <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('svc.claim.list')}</h3>
              {(openDevice.claims ?? []).length === 0 ? (
                <p className="text-xs text-fg-subtle">—</p>
              ) : (
                claimsList(openDevice)
              )}
            </section>
            <section>
              <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('svc.warranty.openTickets')}</h3>
              {deviceTickets(openDevice.serial).length === 0 ? (
                <p className="text-xs text-fg-subtle">—</p>
              ) : (
                <ul className="space-y-1 text-[13px]">
                  {deviceTickets(openDevice.serial).map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-2">
                      <Link
                        to="/service/tickets"
                        search={{ ticket: x.id }}
                        className="min-w-0 truncate text-accent hover:underline"
                      >
                        <span className="font-mono text-xs">{x.code}</span> · {f.l(x.subject)}
                      </Link>
                      <StatusBadge status={x.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </RecordDetails>
      <RecordDetails
        open={openProject !== undefined && !busy}
        onClose={closeDetails}
        title={openProject ? t('svc.warranty.projectTitle', { code: openProject.code }) : ''}
        subtitle={openProject ? f.l(openProject.title) : undefined}
        fields={
          openProject && projectTerms
            ? [
                { label: t('svc.col.client'), value: f.l(clientById(openProject.clientId)?.name) },
                { label: t('svcRep.col.project'), value: openProject.code },
                { label: t('svc.warranty.start'), value: f.date(projectTerms.start) },
                { label: t('svc.warranty.end'), value: f.date(projectTerms.end) },
                { label: t('svc.warranty.remaining'), value: remaining(remainingDays(projectTerms.end, today)) },
                { label: t('svc.warranty.source'), value: t(`svc.warranty.sources.${projectTerms.source}`) }
              ]
            : []
        }
        links={openProject ? projectLinks(openProject.id) : undefined}
      >
        {openProject && (
          <section>
            <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('svc.warranty.devices')}</h3>
            {projectDevices.length === 0 ? (
              <p className="text-xs text-fg-subtle">{t('svc.warranty.noDevices')}</p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                {projectDevices.map((d) => {
                  const days = remainingDays(d.warrantyEnd, today);
                  return (
                    <li key={d.serial}>
                      <button
                        type="button"
                        onClick={() => setOpen(d.serial)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start hover:bg-surface-2"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{d.model}</span>
                          <span className="block font-mono text-xs text-fg-subtle">{d.serial}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                          <Badge tone={days < 0 ? 'danger' : days <= 30 ? 'warning' : 'success'} dot>
                            {days >= 0 ? t('svc.warranty.valid') : t('svc.warranty.expired')}
                          </Badge>
                          <span className="text-fg-subtle">{remaining(days)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </RecordDetails>
      <FormDialog
        key={claiming?.serial ?? 'claiming-none'}
        schema={warrantyClaimSchema}
        serverError={raise.error}
        open={claiming !== null}
        onClose={() => setClaiming(null)}
        title={t('svc.claim.title', { serial: claiming?.serial ?? '' })}
        description={t('svc.claim.hint')}
        submitLabel={t('svc.claim.raise')}
        busy={raise.isPending}
        initial={{ ticketId: claiming ? (deviceTickets(claiming.serial)[0]?.id ?? '') : '' }}
        fields={[
          { name: 'issue', label: t('svc.claim.issue'), type: 'textarea', required: true, full: true },
          {
            name: 'ticketId',
            label: t('svc.claim.ticket'),
            type: 'select',
            full: true,
            options: [
              { value: '', label: t('svc.claim.noTicket') },
              ...(claiming ? deviceTickets(claiming.serial) : []).map((x) => ({
                value: x.id,
                label: `${x.code} · ${f.l(x.subject)}`
              }))
            ]
          }
        ]}
        onSubmit={(v) =>
          claiming &&
          raise.mutate(
            { serial: claiming.serial, issue: v.issue, ticketId: v.ticketId || undefined },
            {
              onSuccess: (device) => {
                toast.success(t('svc.claim.raised', { code: device.claims?.[0]?.code ?? '' }));
                setClaiming(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={deciding?.claim.id ?? 'deciding-none'}
        schema={claimDecisionSchema}
        serverError={decide.error}
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={t('svc.claim.decideTitle', { code: deciding?.claim.code ?? '' })}
        description={deciding?.claim.issue}
        submitLabel={t('common.save')}
        busy={decide.isPending}
        initial={{ outcome: 'approved' }}
        fields={[
          {
            name: 'outcome',
            label: t('svc.claim.outcome'),
            type: 'select',
            required: true,
            options: (['approved', 'rejected'] as const).map((v) => ({ value: v, label: t(`svc.claim.status.${v}`) }))
          },
          { name: 'note', label: t('svc.claim.note'), required: true, full: true }
        ]}
        onSubmit={(v) =>
          deciding &&
          decide.mutate(
            {
              serial: deciding.serial,
              claimId: deciding.claim.id,
              approve: v.outcome === 'approved',
              note: v.note
            },
            {
              onSuccess: () => {
                toast.success(t('svc.claim.decided', { code: deciding.claim.code }));
                setDeciding(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
