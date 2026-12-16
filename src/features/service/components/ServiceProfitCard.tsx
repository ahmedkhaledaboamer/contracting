import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import { Card, CardHeader } from '../../../components/ui/Card';
import { useClientById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { useServiceCosts } from '../../backoffice/api';

const heads = ['jobs', 'revenue', 'parts', 'labor', 'transport', 'cost', 'profit'] as const;

/** SRV-01: what each contract and paid ticket earned and cost, for the roles that see cost. */
export function ServiceProfitCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const clientById = useClientById();
  const may = mayCall(role, 'service', 'listCosts', true);
  const { data } = useServiceCosts({ enabled: may });
  if (!may || !data || data.rows.length === 0) return null;
  const rows = [...data.rows].sort((a, b) => a.profit - b.profit);
  return (
    <Card>
      <CardHeader title={t('svc.costs.profitTitle')} subtitle={t('svc.costs.profitHint')} />
      <div className="max-h-[420px] overflow-auto px-5 pb-4">
        <table className="w-full text-[13px]">
          <thead className="text-xs text-fg-subtle">
            <tr>
              <th className="py-2 text-start font-medium">{t('svc.costs.record')}</th>
              {heads.map((h) => (
                <th key={h} className="py-2 ps-3 text-end font-medium">
                  {t(`svc.costs.${h}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.kind}-${r.id}`} className="border-t border-line">
                <td className="py-2">
                  <Link
                    to={`${r.kind === 'amc' ? '/service/amc' : '/service/tickets'}?open=${encodeURIComponent(r.id)}`}
                    className="font-mono text-xs hover:text-accent"
                  >
                    {r.code}
                  </Link>
                  <span className="block text-xs text-fg-subtle">{f.l(clientById(r.clientId)?.name)}</span>
                </td>
                <td className="ps-3 text-end tabular-nums">{f.number(r.jobs)}</td>
                {(['revenue', 'parts', 'labor', 'transport', 'cost'] as const).map((k) => (
                  <td key={k} className="ps-3 text-end tabular-nums">
                    {f.money(r[k])}
                  </td>
                ))}
                <td
                  className={cn(
                    'ps-3 text-end font-medium tabular-nums',
                    r.profit < 0 ? 'text-danger' : 'text-success'
                  )}
                >
                  {f.money(r.profit)}
                  {r.recognized !== undefined && (
                    <span className="block text-xs font-normal text-fg-subtle">
                      {t('svc.costs.recognized', {
                        amount: f.money(r.recognized),
                        profit: f.money(r.recognizedProfit ?? 0)
                      })}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
