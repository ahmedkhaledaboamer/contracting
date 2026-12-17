import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { SiteSurvey } from '../../../types/records';
import { cityById } from '../../../config/cities';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { RecordDetails, type RecordLink } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';

/** A site survey: where and when, who visits, what was measured on site and the BOQ it led to. */
export function SurveyDetails({
  survey: s,
  onClose,
  clientName,
  engineerName,
  links,
  actions
}: {
  survey: SiteSurvey;
  onClose: () => void;
  clientName: string;
  engineerName: string;
  links: RecordLink[];
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const points = s.systems.filter((sys) => s.points[sys] !== undefined);

  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${s.code} · ${f.l(s.title)}`}
      subtitle={<StatusBadge status={s.status} />}
      fields={[
        { label: t('surveys.col.client'), value: clientName },
        { label: t('surveys.col.engineer'), value: engineerName },
        { label: t('surveys.col.city'), value: f.l(cityById[s.cityId]?.name) },
        { label: t('crmForms.survey.address'), value: s.siteAddress },
        { label: t('status.requested'), value: f.date(s.requestedAt) },
        { label: t('surveys.col.scheduled'), value: s.scheduledAt ? f.date(s.scheduledAt) : undefined },
        { label: t('surveys.col.completed'), value: s.completedAt ? f.date(s.completedAt) : undefined },
        { label: t('surveys.attachment.title'), value: f.number(s.attachments?.length ?? 0) },
        ...(s.status === 'completed'
          ? [
              { label: t('surveys.floors'), value: f.number(s.floors) },
              { label: t('surveys.area'), value: f.number(s.areaSqm) }
            ]
          : []),
        {
          label: t('leads.col.systems'),
          value: s.systems.map((sys) => f.l(systemById[sys].label)).join(', '),
          full: true
        },
        // A completed survey always says whether there are notes, so an empty field is never mistaken for missing data.
        ...(s.notes?.trim()
          ? [{ label: t('surveys.notes'), value: s.notes, full: true }]
          : s.status === 'completed'
            ? [{ label: t('surveys.notes'), value: t('surveys.noNotes'), full: true }]
            : [])
      ]}
      links={links}
      actions={actions}
    >
      {s.status === 'completed' && points.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('recSales.measuredPoints')}</h3>
          <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
            {points.map((sys) => (
              <li key={sys} className="flex justify-between px-3 py-1.5">
                <span className="text-fg-muted">{f.l(systemById[sys].label)}</span>
                <span className="tabular-nums">{f.number(s.points[sys] ?? 0)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(s.cancellations ?? []).length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('recSales.cancelledVisits')}</h3>
          <ul className="space-y-1.5 text-[13px]">
            {(s.cancellations ?? []).map((c) => (
              <li key={c.at} className="rounded-lg border border-line px-3 py-1.5">
                {f.date(c.date)} · {c.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </RecordDetails>
  );
}
