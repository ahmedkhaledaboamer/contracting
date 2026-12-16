import { useTranslation } from 'react-i18next';
import { Dialog } from '../../../components/ui/Dialog';
import { Button } from '../../../components/ui/Button';
import { exportCsv } from '../../../lib/exportTable';
import type { PayrollLine } from '../../../utils/finance';
import { buildWpsSifPreview } from '../payrollEngine';

export function WpsPreviewDialog({
  open,
  onClose,
  month,
  lines,
  accountOf
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  /** Only the employees paid through WPS in this run. */
  lines: PayrollLine[];
  /** The employee's salary account (IBAN), when known. */
  accountOf?: (employeeId: string) => string;
}) {
  const { t } = useTranslation();
  const preview = buildWpsSifPreview(
    month,
    'HH-MOCK-EMPLOYER',
    lines.map((line) => ({
      employeeId: line.employeeId,
      bankRoutingCode: 'MOCKBANK',
      account: accountOf?.(line.employeeId) || `MOCK-${line.employeeId}`,
      net: line.net
    }))
  );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={t('finance.payroll.wpsTitle')}
      description={t('finance.payroll.wpsDisclaimer')}
      footer={
        <Button
          variant="primary"
          onClick={() =>
            exportCsv({
              name: `wps-sif-preview-${month}`,
              title: 'WPS SIF preview',
              rtl: false,
              headers: ['record'],
              rows: preview.split('\n').map((line) => [line])
            })
          }
        >
          {t('finance.payroll.wpsDownload')}
        </Button>
      }
    >
      <pre className="max-h-96 overflow-auto rounded-lg border border-line bg-surface-2 p-4 text-xs">{preview}</pre>
    </Dialog>
  );
}
