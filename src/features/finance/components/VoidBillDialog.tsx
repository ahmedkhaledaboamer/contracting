import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Bill } from '../../../types/backoffice';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { FormDialog } from '../../../components/ui/FormDialog';
import { financeRepository } from '../repository';
import { voidBillSchema } from '../schemas';

/**
 * Accounts voids a supplier bill nothing was paid on. The bill stays in the list as void with its reason; the ledger
 * reverses its posting (and any debit notes).
 */
export function VoidBillDialog({ bill, onClose }: { bill: Bill | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const run = useCommand(financeRepository.voidBill);
  return (
    <FormDialog
      key={bill?.id ?? 'none'}
      schema={voidBillSchema}
      serverError={run.error}
      open={bill !== null}
      onClose={onClose}
      title={t('finForms.void.title', { code: bill?.code ?? '' })}
      description={t('finForms.void.hint', { amount: f.money(bill?.amount ?? 0), reference: bill?.poCode ?? '' })}
      submitLabel={t('finForms.void.submit')}
      submitTone="danger"
      busy={run.isPending}
      fields={[{ name: 'reason', label: t('finForms.void.reason'), type: 'textarea', required: true, full: true }]}
      onSubmit={(v) =>
        bill &&
        run.mutate(
          { id: bill.id, reason: v.reason },
          {
            onSuccess: (b) => {
              toast.success(t('finForms.void.done', { code: b.code }));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
