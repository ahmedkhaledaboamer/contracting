import { useTranslation } from 'react-i18next';
import type { ProjectHandoff } from '../../../types/records';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useRecordLinks } from '../../../hooks/useOpenRecord';
import { useClientById, useEmployeeById } from '../../../hooks/useLookups';

/** A project handoff from Sales to Technical: the records it carries, its BOQ lines and where the project stands. */
export function HandoffDetails({
  handoff: h,
  onClose,
  contractId,
  projectTo
}: {
  handoff: ProjectHandoff;
  onClose: () => void;
  contractId?: string;
  /** The registered project's page, once Technical registered it. */
  projectTo?: string;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const links = useRecordLinks();

  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${h.code} · ${f.l(h.title)}`}
      subtitle={<StatusBadge status={h.status} />}
      fields={[
        { label: t('contracts.col.client'), value: f.l(clientById(h.clientId)?.name) },
        { label: t('contracts.col.owner'), value: f.l(employeeById(h.ownerId)?.name) },
        { label: t('contracts.col.code'), value: h.contractCode },
        { label: t('contracts.col.quotation'), value: h.quotationCode },
        { label: t('contracts.col.boq'), value: h.boqCode },
        { label: t('recSales.survey'), value: h.surveyCode },
        { label: t('contracts.col.value'), value: f.money(h.value) },
        { label: t('contracts.col.created'), value: f.date(h.createdAt) },
        {
          label: t('leads.col.systems'),
          value: h.systems.map((s) => f.l(systemById[s].label)).join(', '),
          full: true
        }
      ]}
      links={links([
        { nav: 'projects', label: t('recSales.project'), to: projectTo },
        {
          nav: 'projects',
          label: t('contracts.register'),
          to: !projectTo && `/projects/new?handoff=${h.id}`
        },
        { nav: 'clients', label: t('recSales.client'), to: `/clients/${h.clientId}` },
        {
          nav: 'contracts',
          label: `${t('recSales.contract')} ${h.contractCode}`,
          to: contractId && `/sales/contracts?open=${contractId}`
        },
        {
          nav: 'quotations',
          label: `${t('recSales.quotation')} ${h.quotationCode}`,
          to: `/sales/quotations?open=${h.quotationCode}`
        },
        { nav: 'boq', label: `${t('recSales.boq')} ${h.boqCode}`, to: `/presales/boq/${h.boqCode}` },
        {
          nav: 'site-surveys',
          label: `${t('recSales.survey')} ${h.surveyCode}`,
          to: `/presales/surveys?open=${h.surveyCode}`
        },
        {
          nav: 'leads',
          label: `${t('recSales.lead')} ${h.leadCode ?? ''}`,
          to: h.leadCode && `/sales/leads?open=${h.leadCode}`
        }
      ])}
    >
      <section>
        <h3 className="mb-2 text-xs font-medium text-fg-subtle">
          {t('contracts.col.lines')} · {f.number(h.boqItems.length)}
        </h3>
        <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line text-[13px]">
          {h.boqItems.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
              <span className="truncate text-fg-muted">
                {f.l(item.name)} · {item.brand} {item.model}
              </span>
              <span className="shrink-0 tabular-nums">× {f.number(item.qty)}</span>
            </li>
          ))}
        </ul>
      </section>
    </RecordDetails>
  );
}
