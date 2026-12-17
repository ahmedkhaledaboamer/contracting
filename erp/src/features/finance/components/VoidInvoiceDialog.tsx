import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Invoice } from '../../../types/backoffice';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useFormat } from '../../../lib/format';
import { FormDialog } from '../../../components/ui/FormDialog';
import { financeRepository } from '../repository';
import { voidBillSchema } from '../schemas';

/**
 * Accounts voids an issued invoice raised in error, while nothing was received on it. The invoice stays in the list as
 * void with its reason; the ledger reverses its posting and it no longer counts as revenue or receivable.
 */
export function VoidInvoiceDialog({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const run = useCommand(financeRepository.voidInvoice);
  return (
    <FormDialog
      key={invoice?.id ?? 'none'}
      schema={voidBillSchema}
      serverError={run.error}
      open={invoice !== null}
      onClose={onClose}
      title={t('finance.void.title', { code: invoice?.code ?? '' })}
      description={t('finance.void.hint', { amount: f.money(invoice?.total ?? 0) })}
      submitLabel={t('finance.void.submit')}
      submitTone="danger"
      busy={run.isPending}
      fields={[{ name: 'reason', label: t('finForms.void.reason'), type: 'textarea', required: true, full: true }]}
      onSubmit={(v) =>
        invoice &&
        run.mutate(
          { id: invoice.id, reason: v.reason },
          {
            onSuccess: (i) => {
              toast.success(t('finance.void.done', { code: i.code }));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
