import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import type { CreditRequest, Invoice } from '../../../types/backoffice';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { amount, minText } from '../../../lib/validation';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Badge } from '../../../components/ui/Badge';
import { financeRepository } from '../repository';

const askSchema = z.object({ amount: amount(), reason: minText(3) });
const refuseSchema = z.object({ note: minText(3) });
const tone = { pending: 'warning', issued: 'success', refused: 'danger' } as const;
/** Nothing to credit on these: not issued yet, or cancelled. */
const noCredit: string[] = ['proforma', 'pendingApproval', 'rejected', 'void', 'cancelled'];

/** SAL-02: Sales ask Accounts for a credit note; Accounts issue it (it then waits for its approval) or refuse. */
export function CreditRequests({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const employeeById = useEmployeeById();
  const [asking, setAsking] = useState(false);
  const [refusing, setRefusing] = useState<CreditRequest | null>(null);
  const ask = useCommand(financeRepository.requestCreditNote);
  const answer = useCommand(financeRepository.answerCreditRequest);
  const rows = invoice.creditRequests ?? [];
  const mayAsk =
    !noCredit.includes(invoice.status) &&
    !rows.some((r) => r.status === 'pending') &&
    mayCall(role, 'finance', 'requestCreditNote', false);
  const mayAnswer = mayCall(role, 'finance', 'answerCreditRequest', false);
  if (!rows.length && !mayAsk) return null;
  const onError = (e: unknown) => toast.error(errorText(t, e));

  return (
    <div className="space-y-2 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-fg-subtle">{t('finance.cn.requests.title')}</p>
        {mayAsk && (
          <Button size="xs" onClick={() => setAsking(true)}>
            {t('finance.cn.requests.ask')}
          </Button>
        )}
      </div>
      {rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span>
            <Badge tone={tone[r.status]} dot>
              {t(`finance.cn.requests.status.${r.status}`)}
            </Badge>{' '}
            {f.l(employeeById(r.by)?.name)} · {f.date(r.at)} · {r.reason}
            {r.note ? ` · ${r.note}` : ''}
          </span>
          <span className="flex items-center gap-2">
            <span className="tabular-nums">{f.money(r.amount)}</span>
            {r.status === 'pending' && r.by !== user.id && mayAnswer && (
              <>
                <Button
                  size="xs"
                  variant="primary"
                  loading={answer.isPending}
                  onClick={() =>
                    answer.mutate(
                      { id: invoice.id, requestId: r.id, accept: true },
                      { onSuccess: () => toast.success(t('common.updated')), onError }
                    )
                  }
                >
                  {t('finance.cn.requests.issue')}
                </Button>
                <Button size="xs" onClick={() => setRefusing(r)}>
                  {t('finance.cn.requests.refuse')}
                </Button>
              </>
            )}
          </span>
        </div>
      ))}
      <FormDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('finance.cn.requests.ask')}
        description={t('finance.cn.requests.hint')}
        submitLabel={t('finance.cn.requests.send')}
        schema={askSchema}
        busy={ask.isPending}
        serverError={ask.error}
        fields={[
          { name: 'amount', label: t('finance.cn.requests.amount'), type: 'amount', decimals: 2, required: true },
          { name: 'reason', label: t('finance.cn.requests.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          ask.mutate(
            { id: invoice.id, amount: v.amount, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('finance.cn.requests.sent'));
                setAsking(false);
              },
              onError
            }
          )
        }
      />
      <FormDialog
        open={refusing !== null}
        onClose={() => setRefusing(null)}
        title={t('finance.cn.requests.refuse')}
        description={refusing?.reason}
        submitLabel={t('finance.cn.requests.refuse')}
        submitTone="danger"
        schema={refuseSchema}
        busy={answer.isPending}
        serverError={answer.error}
        fields={[
          { name: 'note', label: t('finance.cn.requests.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={({ note }) =>
          refusing &&
          answer.mutate(
            { id: invoice.id, requestId: refusing.id, accept: false, note },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setRefusing(null);
              },
              onError
            }
          )
        }
      />
    </div>
  );
}
