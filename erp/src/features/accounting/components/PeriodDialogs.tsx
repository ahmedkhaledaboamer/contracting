import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CheckIcon } from 'lucide-react';
import type { AccountingPeriod, CloseCheckKey } from '../../../types/accounting';
import { useEmployeeById } from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Input } from '../../../components/ui/Input';
import { usePeriodChecklist } from '../api';
import { accountingRepository } from '../repository';
import { reopenPeriodSchema } from '../schemas';

/** ACC-08: the month-end checklist. The Accountant writes a note on every open point; management closes or returns. */
export function PeriodCloseDialog({
  period,
  deciding,
  onClose
}: {
  period: AccountingPeriod;
  deciding: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const checks = usePeriodChecklist(period.id);
  const ask = useCommand(accountingRepository.requestPeriodClose);
  const decide = useCommand(accountingRepository.closePeriod);
  const [notes, setNotes] = useState<Partial<Record<CloseCheckKey, string>>>({});
  const [reason, setReason] = useState('');
  const items = checks.data ?? [];
  const request = period.closeRequest;
  const blocked = items.some((i) => i.critical && !i.ok);
  const missing = items.some((i) => !i.ok && (notes[i.key] ?? '').trim().length < 3);
  const fail = (error: unknown) => toast.error(errorText(t, error));
  const done = (message: string) => ({
    onSuccess: () => {
      toast.success(message);
      onClose();
    },
    onError: fail
  });

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('acct.period.closeTitle', { period: period.id })}
      description={t('acct.period.closeBody')}
      footer={
        deciding ? (
          <>
            <Button
              variant="secondary"
              disabled={reason.trim().length < 3}
              loading={decide.isPending}
              onClick={() => decide.mutate({ id: period.id, approve: false, reason }, done(t('acct.close.returned')))}
            >
              {t('acct.close.return')}
            </Button>
            <Button
              variant="primary"
              disabled={blocked || checks.isLoading}
              loading={decide.isPending}
              onClick={() =>
                decide.mutate({ id: period.id, approve: true }, done(t('acct.period.closed', { period: period.id })))
              }
            >
              {t('acct.period.close')}
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            disabled={blocked || missing || checks.isLoading}
            loading={ask.isPending}
            onClick={() => ask.mutate({ id: period.id, notes }, done(t('acct.close.asked')))}
          >
            {t('acct.close.ask')}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {request?.status === 'returned' && (
          <p className="text-sm text-fg-muted">
            {t('acct.close.returnedNote', {
              name: f.l(employeeById(request.decidedBy)?.name),
              reason: request.reason
            })}
          </p>
        )}
        {deciding && request && (
          <p className="text-sm text-fg-muted">
            {t('acct.close.askedBy', { name: f.l(employeeById(request.by)?.name), date: f.date(request.at) })}
          </p>
        )}
        <ul className="flex flex-col divide-y divide-border">
          {items.map((i) => {
            const given = request?.notes.find((n) => n.key === i.key)?.note;
            return (
              <li key={i.key} className="flex flex-col gap-1.5 py-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-fg">{t(`acct.close.checks.${i.key}`)}</span>
                  {i.ok ? (
                    <Badge tone="success">
                      <CheckIcon className="size-3" aria-hidden /> {t('acct.close.ok')}
                    </Badge>
                  ) : (
                    <Badge tone={i.critical ? 'danger' : 'warning'}>
                      {i.confirm
                        ? t('acct.close.confirm')
                        : `${t(i.critical ? 'acct.close.critical' : 'acct.close.open')} · ${f.number(i.count)}`}
                    </Badge>
                  )}
                </div>
                {deciding
                  ? given && <p className="text-xs text-fg-muted">{given}</p>
                  : !i.ok &&
                    !i.critical && (
                      <Input
                        value={notes[i.key] ?? ''}
                        aria-label={t('acct.close.noteFor', { point: t(`acct.close.checks.${i.key}`) })}
                        placeholder={t('acct.close.note')}
                        onChange={(e) => setNotes({ ...notes, [i.key]: e.target.value })}
                      />
                    )}
              </li>
            );
          })}
        </ul>
        {deciding && (
          <Input
            value={reason}
            aria-label={t('acct.close.returnReason')}
            placeholder={t('acct.close.returnReason')}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
      </div>
    </Dialog>
  );
}

/** A closed month opens again only with a reason, which the audit trail keeps. */
export function PeriodReopenDialog({ period, onClose }: { period: AccountingPeriod; onClose: () => void }) {
  const { t } = useTranslation();
  const reopen = useCommand(accountingRepository.reopenPeriod);
  return (
    <FormDialog
      open
      onClose={onClose}
      title={t('acct.close.reopenTitle', { period: period.id })}
      description={t('acct.close.reopenHint')}
      submitLabel={t('acct.period.reopen')}
      schema={reopenPeriodSchema}
      serverError={reopen.error}
      busy={reopen.isPending}
      fields={[{ name: 'reason', label: t('acct.close.reason'), required: true, full: true }]}
      onSubmit={({ reason }) =>
        reopen.mutate(
          { id: period.id, reason },
          {
            onSuccess: () => {
              toast.success(t('acct.period.reopened', { period: period.id }));
              onClose();
            }
          }
        )
      }
    />
  );
}
