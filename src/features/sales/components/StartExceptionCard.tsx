import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import type { Contract } from '../../../types/records';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { minText } from '../../../lib/validation';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { gateReason } from '../gateReason';
import { salesRepository } from '../repository';

const askSchema = z.object({ reason: minText(3), payBy: z.string() });
const decideSchema = z.object({ note: minText(3) });

/** SAL-03: a signed contract whose first payment is not in yet may start once the GM or CEO allow it. */
export function StartExceptionCard({ contract }: { contract: Contract }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const [asking, setAsking] = useState(false);
  const [deciding, setDeciding] = useState<'approve' | 'reject' | null>(null);
  const ask = useCommand(salesRepository.requestStartException);
  const decide = useCommand(salesRepository.decideStartException);
  const x = contract.startException;
  const unpaid = contract.status === 'signed' && gateReason(contract.gate) === 'contracts.blocked.payment';
  const mayAsk = unpaid && x?.status !== 'pending' && mayCall(role, 'sales', 'requestStartException', false);
  const mayDecide =
    x?.status === 'pending' && x.by !== user.id && mayCall(role, 'sales', 'decideStartException', false);
  if (!x && !mayAsk) return null;

  return (
    <section className="space-y-2 rounded-lg border border-line p-3">
      <p className="flex items-center gap-2 font-medium">
        {t('contracts.exception.title')}
        {x && <StatusBadge status={x.status} />}
      </p>
      {x && (
        <div className="space-y-0.5 text-xs text-fg-muted">
          <p>
            {f.l(employeeById(x.by)?.name)} · {f.date(x.at)} · {x.reason}
          </p>
          {x.payBy && <p>{t('contracts.exception.payByDate', { date: f.date(x.payBy) })}</p>}
          {x.decidedBy && (
            <p>
              {f.l(employeeById(x.decidedBy)?.name)} · {x.note}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {mayAsk && (
          <Button size="sm" onClick={() => setAsking(true)}>
            {t('contracts.exception.ask')}
          </Button>
        )}
        {mayDecide && (
          <>
            <Button size="sm" variant="primary" onClick={() => setDeciding('approve')}>
              {t('approvals.approve')}
            </Button>
            <Button size="sm" onClick={() => setDeciding('reject')}>
              {t('approvals.reject')}
            </Button>
          </>
        )}
      </div>
      <FormDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('contracts.exception.ask')}
        description={t('contracts.exception.hint')}
        submitLabel={t('contracts.exception.send')}
        schema={askSchema}
        busy={ask.isPending}
        serverError={ask.error}
        fields={[
          { name: 'reason', label: t('contracts.exception.reason'), type: 'textarea', required: true, full: true },
          { name: 'payBy', label: t('contracts.exception.payBy'), type: 'date' }
        ]}
        onSubmit={({ reason, payBy }) =>
          ask.mutate(
            { id: contract.id, reason, ...(payBy ? { payBy } : {}) },
            {
              onSuccess: () => {
                toast.success(t('contracts.exception.sent'));
                setAsking(false);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
      <FormDialog
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={t('contracts.exception.title')}
        description={x?.reason}
        submitLabel={t(deciding === 'reject' ? 'approvals.reject' : 'approvals.approve')}
        submitTone={deciding === 'reject' ? 'danger' : 'primary'}
        schema={decideSchema}
        busy={decide.isPending}
        serverError={decide.error}
        fields={[{ name: 'note', label: t('contracts.exception.note'), type: 'textarea', required: true, full: true }]}
        onSubmit={({ note }) =>
          decide.mutate(
            { id: contract.id, approve: deciding === 'approve', note },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setDeciding(null);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
    </section>
  );
}
