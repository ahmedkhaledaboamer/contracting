import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusIcon, ReceiptIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useAdvances, useClaims } from '../../backoffice/api';
import { ClaimDialog, RequestAdvanceDialog } from '../components/ExpenseForms';
import { AdvancesTable, ClaimsTable } from '../components/ExpenseTables';

type Tab = 'advances' | 'claims';

/** ACC-06 self-service: one's own cash advances (ask, settle with receipts) and expense claims. */
export function MyExpensesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { user } = usePermission();
  const advances = useAdvances();
  const claims = useClaims();
  const [tab, setTab] = useState<Tab>('advances');
  const [requesting, setRequesting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  // The API sends Accounts and management everyone's; this page is about one's own.
  const mine = (advances.data ?? []).filter((a) => a.employeeId === user.id);
  const myClaims = (claims.data ?? []).filter((c) => c.employeeId === user.id);

  return (
    <div className={page}>
      <PageHeader
        title={t('finance.expenses.myTitle')}
        description={t('finance.expenses.mySubtitle')}
        actions={
          <>
            <Button size="sm" icon={<ReceiptIcon />} onClick={() => setClaiming(true)}>
              {t('finance.expenses.newClaim')}
            </Button>
            <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={() => setRequesting(true)}>
              {t('finance.expenses.requestAdvance')}
            </Button>
          </>
        }
      />
      <StatTiles
        isLoading={advances.isLoading}
        tiles={[
          {
            label: t('finance.expenses.outstanding'),
            value: f.money(mine.reduce((s, a) => s + a.outstanding, 0))
          },
          { label: t('status.overdue'), value: f.number(mine.filter((a) => a.overdue).length) },
          {
            label: t('finance.expenses.claimsOpen'),
            value: f.number(myClaims.filter((c) => c.status === 'pending' || c.status === 'approved').length)
          }
        ]}
      />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'advances', label: t('finance.expenses.advances'), count: mine.length },
          { id: 'claims', label: t('finance.expenses.claims'), count: myClaims.length }
        ]}
      />
      {tab === 'advances' ? (
        <AdvancesTable
          rows={mine}
          isLoading={advances.isLoading}
          isError={advances.isError}
          onRetry={() => void advances.refetch()}
        />
      ) : (
        <ClaimsTable
          rows={myClaims}
          isLoading={claims.isLoading}
          isError={claims.isError}
          onRetry={() => void claims.refetch()}
        />
      )}
      <RequestAdvanceDialog open={requesting} onClose={() => setRequesting(false)} />
      <ClaimDialog open={claiming} onClose={() => setClaiming(false)} />
    </div>
  );
}
