import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { RowData } from '@tanstack/react-table';
import { useColumnKit } from '../../../hooks/useColumnKit';
import type { ColumnDef } from '../../../lib/table';
import { SiteStatusBadge } from './SiteStatusBadge';

/** The shared column kit plus a status column that shows (and exports) the module's own status names. */
export function useSiteColumns<T extends RowData>() {
  const kit = useColumnKit<T>();
  const { t } = useTranslation();
  return useMemo(() => {
    const siteStatus = (id: string, header: string, get: (r: T) => string): ColumnDef<T> => ({
      id,
      accessorFn: get,
      filterFn: 'equalsString',
      header,
      meta: { label: header, exportValue: (r) => t(`siteOps.status.${get(r)}`) },
      cell: ({ row }) => <SiteStatusBadge status={get(row.original)} />
    });
    return { ...kit, siteStatus };
  }, [kit, t]);
}
