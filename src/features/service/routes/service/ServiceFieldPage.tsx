import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SmartphoneIcon, LifeBuoyIcon, ClipboardListIcon, CheckIcon, PlayIcon, CameraIcon } from 'lucide-react';
import type { Ticket } from '../../../../types/backoffice';
import { TicketNoteDialog } from '../../components/TicketForms';
import { quoteBlocker } from '../../visitRules';
import { errorText } from '../../../../lib/api/errorText';
import { usePermission } from '../../../../hooks/usePermission';
import { useFormat } from '../../../../lib/format';
import { SignaturePad } from '../../../../components/ui/SignaturePad';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';
import { Dialog } from '../../../../components/ui/Dialog';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { Textarea, Input } from '../../../../components/ui/Input';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useTickets } from '../../../backoffice/api';
import { readPhotos } from '../../../../utils/readPhotos';
import { useCommand } from '../../../../lib/api/useCommand';
import { serviceRepository } from '../../repository';
import { useClientById } from '../../../../hooks/useLookups';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { open, byId, byCode } from './shared';
import { SlaTimer } from './ticketParts';
import { TicketDialog } from './TicketDialog';

export function ServiceFieldPage() {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const { data, isLoading, isError, refetch } = useTickets();
  const start = useCommand(serviceRepository.startVisit, (id: string) => ({ id }));
  const close = useCommand(
    serviceRepository.closeTicket,
    (v: { id: string; photos: string[]; signature?: string; workDone: string; partsUsed: string; signedBy: string }) =>
      v
  );
  const [closing, setClosing] = useState<Ticket | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [signature, setSignature] = useState('');
  const [report, setReport] = useState({ workDone: '', partsUsed: '', signedBy: '' });
  const [reporting, setReporting] = useState<Ticket | null>(null);
  const canEdit = can('maintenance', 'edit');
  const noAccess = canEdit ? undefined : t('common.noPermission');
  const mine = (data ?? []).filter((x) => x.techId === user.id && open(x));
  const { record: viewing, open: openTicket, close: closeTicket } = useOpenRecord(data, byId, { keys: byCode });

  if (isError)
    return (
      <div className="mx-auto max-w-md p-4">
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  if (isLoading)
    return (
      <div className="mx-auto max-w-md p-4">
        <Skeleton className="h-60 rounded-xl" />
      </div>
    );

  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <SmartphoneIcon className="size-5 text-accent" />
          {t('svc.field.title')}
        </h1>
        <p className="text-[13px] text-fg-muted">{t('svc.field.count', { n: f.number(mine.length) })}</p>
      </div>
      {mine.length === 0 && (
        <Card>
          <EmptyState icon={LifeBuoyIcon} title={t('svc.field.emptyTitle')} />
        </Card>
      )}
      {mine.map((x) => (
        <Card key={x.id} className="space-y-2 p-4 text-[13px]">
          <button type="button" onClick={() => openTicket(x)} className="block w-full space-y-2 text-start">
            <span className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-fg-subtle">{x.code}</span>
              <StatusBadge status={x.priority} />
            </span>
            <span className="block font-medium hover:text-accent hover:underline">{f.l(x.subject)}</span>
          </button>
          <p className="text-xs text-fg-subtle">{f.l(clientById(x.clientId)?.name)}</p>
          <SlaTimer ticket={x} />
          {x.status === 'inProgress' && (
            <Button
              className="h-11 w-full"
              variant="ghost"
              icon={<ClipboardListIcon />}
              disabledReason={noAccess}
              onClick={() => setReporting(x)}
            >
              {t('svc.notes.visit')}
            </Button>
          )}
          {x.status === 'inProgress' ? (
            <Button
              className="h-11 w-full"
              variant="primary"
              icon={<CheckIcon />}
              disabledReason={noAccess ?? (quoteBlocker(x) ? t('svc.quote.needed') : undefined)}
              onClick={() => {
                setPhotos([]);
                setSignature('');
                setReport({ workDone: '', partsUsed: '', signedBy: '' });
                setClosing(x);
              }}
            >
              {t('svc.field.resolve')}
            </Button>
          ) : (
            <Button
              className="h-11 w-full"
              icon={<PlayIcon />}
              disabledReason={noAccess}
              onClick={() =>
                start.mutate(x.id, {
                  onSuccess: () => toast.success(t('svc.field.started')),
                  onError: (error) => toast.error(errorText(t, error))
                })
              }
            >
              {t('svc.field.start')}
            </Button>
          )}
        </Card>
      ))}
      <Dialog
        open={closing !== null}
        onClose={() => setClosing(null)}
        title={t('svc.field.resolve')}
        description={t('svc.field.resolveHint')}
        footer={
          <Button
            size="sm"
            variant="primary"
            loading={close.isPending}
            disabledReason={
              !report.workDone.trim()
                ? t('svc.rules.workDoneRequired')
                : signature
                  ? undefined
                  : t('svc.field.signatureRequired')
            }
            onClick={() =>
              closing &&
              close.mutate(
                { id: closing.id, photos, signature, ...report },
                {
                  onSuccess: () => {
                    toast.success(t('svc.field.resolved'));
                    setClosing(null);
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('svc.field.confirm')}
          </Button>
        }
      >
        <div className="space-y-3 text-[13px]">
          <Textarea
            rows={3}
            aria-label={t('svc.notes.workDone')}
            placeholder={t('svc.notes.workDone')}
            value={report.workDone}
            onChange={(e) => setReport((r) => ({ ...r, workDone: e.target.value }))}
          />
          <Input
            aria-label={t('svc.notes.partsUsed')}
            placeholder={t('svc.notes.partsHint')}
            value={report.partsUsed}
            onChange={(e) => setReport((r) => ({ ...r, partsUsed: e.target.value }))}
          />
          <Input
            aria-label={t('svc.report.signedBy')}
            placeholder={t('svc.report.signedBy')}
            value={report.signedBy}
            onChange={(e) => setReport((r) => ({ ...r, signedBy: e.target.value }))}
          />
          <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line hover:bg-surface-2">
            <CameraIcon className="size-4" />
            {t('svc.field.photos', { n: f.number(photos.length) })}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="sr-only"
              onChange={(e) => void readPhotos(e.target.files).then((list) => setPhotos((s) => [...s, ...list]))}
            />
          </label>
          <div>
            <p className="mb-1 text-xs text-fg-subtle">{t('svc.field.signature')}</p>
            <SignaturePad label={t('svc.field.signature')} onChange={(data) => setSignature(data ?? '')} />
          </div>
        </div>
      </Dialog>
      <TicketNoteDialog ticket={reporting} kind="visit" onClose={() => setReporting(null)} />
      <TicketDialog ticket={viewing} onClose={closeTicket} />
    </div>
  );
}
