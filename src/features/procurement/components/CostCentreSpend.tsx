import { useTranslation } from 'react-i18next';
import { Card, CardHeader } from '../../../components/ui/Card';
import { useListLabel } from '../../../hooks/useFixedLists';
import { useFormat } from '../../../lib/format';
import type { PurchaseRequest } from '../../../types/operations';
import { spendByCentre } from '../spend';

/** SRF-02: what purchases outside projects charge to each cost centre. */
export function CostCentreSpend({ requests }: { requests: PurchaseRequest[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useListLabel('costCentres');
  const rows = spendByCentre(requests);
  if (rows.length === 0) return null;
  return (
    <Card>
      <CardHeader title={t('proc.pr.byCentre')} subtitle={t('proc.pr.byCentreSub')} />
      <ul className="grid gap-x-8 gap-y-2 px-5 pb-4 text-[13px] md:grid-cols-2">
        {rows.map((r) => (
          <li key={r.id} className="flex justify-between gap-3">
            <span className="text-fg-muted">{nameOf(r.id)}</span>
            <span className="tabular-nums">{f.money(r.value)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
