import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Employee } from '../../../types/domain';
import { branches } from '../../../config/cities';
import { useFormat } from '../../../lib/format';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { useRecordLinks } from '../../../hooks/useOpenRecord';
import { useDealList, useFeature, useQuotationList } from '../../../hooks/useLookups';
import { salesEngineerStats } from '../engineerStats';

/** A sales engineer's target, workload and results, with links to their pipeline, leads and quotations. */
export function SalesEngineerDetails({
  engineer: e,
  onClose,
  actions
}: {
  engineer: Employee;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const branchesOn = useFeature('multiBranch');
  const deals = useDealList();
  const quotations = useQuotationList();
  const links = useRecordLinks();
  const s = salesEngineerStats(e.id, deals, quotations);
  const pct = e.monthlyTarget ? ((e.achieved ?? 0) / e.monthlyTarget) * 100 : 0;

  return (
    <RecordDetails
      open
      onClose={onClose}
      title={f.l(e.name)}
      subtitle={f.l(e.title)}
      fields={[
        // GEN-02: the branch only while Settings › Features has several branches on.
        ...(branchesOn
          ? [{ label: t('targets.col.branch'), value: f.l(branches.find((b) => b.id === e.branch)?.name) }]
          : []),
        { label: t('engineers.col.phone'), value: <span dir="ltr">{e.phone}</span> },
        { label: t('lead.email'), value: e.email },
        { label: t('targets.col.target'), value: e.monthlyTarget ? f.money(e.monthlyTarget) : undefined },
        { label: t('targets.col.achieved'), value: f.money(e.achieved ?? 0) },
        { label: t('targets.col.progress'), value: f.percent(pct, 1) },
        { label: t('engineers.col.open'), value: f.number(s.openDeals) },
        { label: t('engineers.col.pipeline'), value: f.money(s.pipeline) },
        { label: t('engineers.col.quotes'), value: f.number(s.quotes) },
        { label: t('engineers.col.won'), value: f.number(s.won) },
        { label: t('engineers.col.winRate'), value: f.percent(s.winRate, 1) }
      ]}
      links={links([
        { nav: 'employees', label: t('recSales.employee'), to: `/hr/employees/${e.id}` },
        { nav: 'pipeline', label: t('recSales.engineerDeals'), to: `/sales/pipeline?owner=${e.id}` },
        { nav: 'leads', label: t('recSales.engineerLeads'), to: `/sales/leads?owner=${e.id}` },
        { nav: 'quotations', label: t('recSales.engineerQuotations'), to: `/sales/quotations?owner=${e.id}` }
      ])}
      actions={actions}
    />
  );
}
