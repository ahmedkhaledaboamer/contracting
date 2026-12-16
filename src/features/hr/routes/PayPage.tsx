import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Tabs } from '../../../components/ui/Tabs';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { page } from '../../../lib/layout';
import { PayRulesCard } from '../components/PayRulesCard';
import { DeductionsTab, LeaversTab, LoansTab, OtherRunsTab, SalaryChangesTab } from '../components/PayTabs';
import { usePayPolicy } from '../payUi';

type Tab = 'changes' | 'deductions' | 'loans' | 'runs' | 'leavers' | 'rules';

/** HR › Pay (HR-01 to HR-12): HR prepares, the GM / CEO approve, Accounts pays; nobody acts on their own pay. */
export function PayPage() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const policy = usePayPolicy();
  const [tab, setTab] = useState<Tab>('changes');
  const tabs: Tab[] = [
    'changes',
    'deductions',
    'loans',
    ...(mayCall(role, 'hr', 'createPayrollRun', false) ? (['runs', 'leavers'] as const) : []),
    'rules'
  ];
  return (
    <div className={page}>
      <PageHeader title={t('hr.pay.title')} description={t('hr.pay.subtitle')} />
      {policy.data && !policy.data.confirmed && tab !== 'rules' && (
        <p className="text-xs text-warning">{t('hr.pay.rules.notConfirmed')}</p>
      )}
      <Tabs tabs={tabs.map((id) => ({ id, label: t(`hr.pay.tabs.${id}`) }))} value={tab} onChange={setTab} />
      {tab === 'changes' && <SalaryChangesTab />}
      {tab === 'deductions' && <DeductionsTab />}
      {tab === 'loans' && <LoansTab />}
      {tab === 'runs' && <OtherRunsTab />}
      {tab === 'leavers' && <LeaversTab />}
      {tab === 'rules' &&
        (policy.data ? (
          <PayRulesCard policy={policy.data} readOnly={!mayCall(role, 'hr', 'setPayPolicy', false)} />
        ) : (
          <Skeleton className="h-64 rounded-xl" />
        ))}
    </div>
  );
}
