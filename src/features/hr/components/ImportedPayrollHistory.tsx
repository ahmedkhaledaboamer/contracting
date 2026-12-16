import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../lib/table';
import { BanknoteIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { useFormat } from '../../../lib/format';
import { historyLine, type PayrollHistoryEntry } from '../payrollHistory';
import { usePayrollHistory } from '../payUi';
import { usePrintPayslip } from './usePrintPayslip';

/**
 * Payslips of the months the old system paid, imported by HR (payrollHistory). Read-only, for whoever sees each
 * employee's payroll lines (HR and Accounts): management sees totals only, so it never gets this table.
 */
export function ImportedPayrollHistory() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, can } = usePermission();
  const allowed = mayCall(role, 'hr', 'listPayrollHistory', true);
  const { data = [], isLoading, isError, refetch } = usePayrollHistory(allowed);
  const k = useColumnKit<PayrollHistoryEntry>();
  const print = usePrintPayslip();
  const columns = useMemo<ColumnDef<PayrollHistoryEntry>[]>(
    () => [
      k.employee('employee', t('finance.petty.employee'), (r) => r.employeeId),
      k.text('month', t('hr.pay.history.month'), (r) => r.month, true),
      k.money('basic', t('finance.payroll.basic'), (r) => r.basic),
      k.money('allowances', t('finance.payroll.allowances'), (r) => r.allowances),
      k.money('overtime', t('finance.payroll.overtime'), (r) => r.overtime),
      k.money('deductions', t('finance.payroll.deductions'), (r) => r.deductions),
      k.money('net', t('finance.payroll.net'), (r) => r.net),
      k.date('paidDate', t('hr.pay.history.paidDate'), (r) => r.paidDate),
      k.text('method', t('hr.pay.history.method'), (r) => t(`hr.pay.method.${r.method}`)),
      k.text('reference', t('hr.pay.history.reference'), (r) => r.reference ?? ''),
      k.actions((r) => (
        <div className="flex items-center gap-2">
          <Badge tone="info">{t('hr.pay.imported')}</Badge>
          {/* Payslips print for HR only, as for the payroll runs. */}
          {role === 'hrManager' && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                print({
                  month: r.month,
                  line: historyLine(r),
                  paidWith: [t(`hr.pay.method.${r.method}`), f.date(r.paidDate), t('hr.pay.importedHint')].join(' · ')
                })
              }
            >
              {t('hr.payslip.print')}
            </Button>
          )}
        </div>
      ))
    ],
    [k, t, f, role, print]
  );
  if (!allowed) return null;
  return (
    <Card>
      <CardHeader title={t('hr.pay.history.title')} subtitle={t('hr.pay.history.subtitle')} />
      <DataTable<PayrollHistoryEntry>
        flush
        data={data}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="payroll-history"
        importEntity="payrollHistory"
        exportTitle={t('hr.pay.history.title')}
        canExport={can('finance', 'export')}
        searchPlaceholder={t('hr.pay.history.search')}
        emptyState={<EmptyState icon={BanknoteIcon} title={t('hr.pay.history.empty')} />}
      />
    </Card>
  );
}
