import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../lib/table';
import type { CampaignRow } from '../../types/records';
import { useFormat } from '../../lib/format';
import { costPerLead, returnOnSpend } from './metrics';

/** CPL and ROI columns that read "Insufficient data" until the campaign has the figures they need. */
export function useCampaignMetricColumns(): { cpl: ColumnDef<CampaignRow>; roi: ColumnDef<CampaignRow> } {
  const { t } = useTranslation();
  const f = useFormat();
  return useMemo(() => {
    const missing = t('campaigns.metrics.insufficient');
    const metric = (
      id: string,
      header: string,
      get: (r: CampaignRow) => number | undefined,
      show: (v: number) => string
    ): ColumnDef<CampaignRow> => ({
      id,
      // Rows without data sort below every real value.
      accessorFn: (r) => get(r) ?? -1,
      header,
      meta: {
        label: header,
        exportValue: (r: CampaignRow) => {
          const v = get(r);
          return v === undefined ? missing : show(v);
        }
      },
      cell: ({ row }) => {
        const v = get(row.original);
        return v === undefined ? (
          <span className="text-xs text-fg-subtle">{missing}</span>
        ) : (
          <span className="tabular-nums">{show(v)}</span>
        );
      }
    });
    return {
      cpl: metric('cpl', t('campaigns.cpl'), costPerLead, (v) => f.money(v, { compact: true })),
      roi: metric('roi', t('analytics.col.roi'), returnOnSpend, (v) => `${f.number(v)}×`)
    };
  }, [t, f]);
}
