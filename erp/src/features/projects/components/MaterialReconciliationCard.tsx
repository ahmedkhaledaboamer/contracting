import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { useFormat } from '../../../lib/format';
import { useMaterialReconciliation } from '../costingApi';
import type { ReconciliationStatus } from '../reconciliation';

const tones: Record<ReconciliationStatus, 'success' | 'danger' | 'warning'> = {
  ok: 'success',
  over: 'danger',
  nonBoq: 'warning'
};

/**
 * PRJ-06: the site reconciliation per model: the BOQ with its waste allowance against what was issued, returned,
 * consumed and installed; what is consumed beyond the allowance is flagged. A substitute issued in place of a BOQ
 * item (PRJ-05) shows as a sub-line under it, its quantities already counted in the item's figures.
 */
export function MaterialReconciliationCard({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const allowed = mayCall(role, 'projects', 'materialReconciliation', true);
  const { data } = useMaterialReconciliation(allowed ? projectId : undefined);
  if (!allowed) return null;
  const lines = data?.lines ?? [];
  const over = lines.filter((l) => l.status === 'over').length;
  const cols = [
    'boq.col.qty',
    'projects.recon.waste',
    'projects.recon.allowed',
    'projects.recon.issued',
    'projects.recon.returned',
    'projects.recon.consumed',
    'projects.recon.installed',
    'projects.recon.site'
  ];
  return (
    <Card>
      <CardHeader
        title={t('projects.recon.title')}
        subtitle={over ? t('projects.recon.overCount', { n: f.number(over) }) : t('projects.recon.hint')}
      />
      <div className="overflow-x-auto px-5 pb-5 text-[13px]">
        {lines.length === 0 ? (
          <p className="text-fg-subtle">{t('projects.recon.none')}</p>
        ) : (
          <table className="w-full min-w-[760px]">
            <thead className="text-xs text-fg-subtle">
              <tr>
                <th className="py-1.5 text-start font-medium">{t('materials.col.name')}</th>
                {cols.map((c) => (
                  <th key={c} className="py-1.5 text-end font-medium">
                    {t(c)}
                  </th>
                ))}
                <th className="px-4 py-1.5 text-start font-medium">{t('projects.recon.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map((l) => (
                <Fragment key={l.model}>
                  <tr>
                    <td className="py-1.5">
                      {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
                    </td>
                    {[
                      l.boqQty,
                      `${f.number(l.wastePercent)} %`,
                      l.allowedQty,
                      l.issuedQty,
                      l.returnedQty,
                      l.consumedQty,
                      l.installedQty,
                      l.siteQty
                    ].map((v, i) => (
                      <td key={cols[i]} className="py-1.5 text-end tabular-nums">
                        {typeof v === 'number' ? f.number(v) : v}
                      </td>
                    ))}
                    <td className="px-4 py-1.5">
                      <Badge tone={tones[l.status]}>
                        {l.status === 'over'
                          ? t('projects.recon.overBy', { n: f.number(l.overQty) })
                          : t(`projects.recon.state.${l.status}`)}
                      </Badge>
                    </td>
                  </tr>
                  {l.substitutes?.map((s) => (
                    <tr key={`${l.model}-${s.model}`} className="text-xs text-fg-muted">
                      <td className="py-1 ps-4">
                        ↳ {t('projects.recon.substitute')}: {f.l(s.name)}{' '}
                        <span className="font-mono text-fg-subtle">{s.model}</span>
                      </td>
                      <td colSpan={3} />
                      {[s.issuedQty, s.returnedQty, s.consumedQty].map((v, i) => (
                        <td key={i} className="py-1 text-end tabular-nums">
                          {f.number(v)}
                        </td>
                      ))}
                      <td colSpan={3} />
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Card>
  );
}
