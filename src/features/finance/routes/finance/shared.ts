import { useTranslation } from 'react-i18next';
import type { Payment } from '../../../../types/backoffice';
import { useFormat } from '../../../../lib/format';
import { useClientById, useProjectCode } from '../../../../hooks/useLookups';
import { isNamedRecord, type InvoicesSearch } from '../../../../lib/drilldownSearch';
import type { FilterChip } from '../../../../components/ui/FilterChips';
import { useScopeChips } from '../../../../hooks/useScopeDrilldown';

/** Record keys for `?open=` look-ups: the id, then the printed code. Module-level so the hooks see stable functions. */
export const byId = (r: { id: string }) => r.id;
export const byCode = (r: { code: string }) => [r.code];
export const isNamed = (r: { id: string; code: string }, wanted: string) => isNamedRecord(r, wanted);

/** Chips for the invoice filters a drill-down link brought. */
export function useInvoiceChips(search: InvoicesSearch): FilterChip[] {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const projectCode = useProjectCode();
  const scopeChips = useScopeChips(search);
  return [
    ...(search.invoice ? [{ key: 'invoice', label: t('drill.record'), value: search.invoice }] : []),
    ...(search.status
      ? [
          {
            key: 'status',
            label: t('drill.status'),
            value: search.status === 'open' ? t('drill.unpaid') : t(`status.${search.status}`)
          }
        ]
      : []),
    ...(search.client
      ? [{ key: 'client', label: t('drill.client'), value: f.l(clientById(search.client)?.name) || search.client }]
      : []),
    ...(search.project
      ? [{ key: 'project', label: t('drill.project'), value: projectCode(search.project) || search.project }]
      : []),
    ...scopeChips
  ];
}

/** Outgoing payments the GM approved show as awaiting execution until Accounts pays them. */
export function paymentStatusKey(p: Payment): string {
  return p.direction === 'out' && p.status === 'approved' ? 'awaitingExecution' : p.status;
}
