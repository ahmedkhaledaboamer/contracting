import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useSubcontractCertificates, useSubcontractors, useSubcontracts } from '../api';
import { AgreementsTab } from '../components/AgreementsTab';
import { SubcontractCertificatesTab } from '../components/SubcontractCertificatesTab';
import { SubcontractorsTab } from '../components/SubcontractorsTab';

type Tab = 'subcontractors' | 'agreements' | 'certificates';

/**
 * Contracting › Subcontractors: the subcontracting firms, their agreements on each project and their monthly
 * certificates. A link to one record (`?sub=`, `?agreement=` or `?certificate=`) opens its tab.
 */
export function SubcontractorsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const subcontractors = useSubcontractors();
  const agreements = useSubcontracts();
  const certificates = useSubcontractCertificates();
  const [subParam] = useRecordParam('sub');
  const [agreementParam] = useRecordParam('agreement');
  const [certificateParam] = useRecordParam('certificate');
  const linked: Tab | null = certificateParam
    ? 'certificates'
    : agreementParam
      ? 'agreements'
      : subParam
        ? 'subcontractors'
        : null;
  const [tab, setTab] = useState<Tab>(linked ?? 'subcontractors');
  // A link to a record of another tab, followed while the page is open, moves to that tab.
  const [seen, setSeen] = useState(linked);
  if (linked !== seen) {
    setSeen(linked);
    if (linked) setTab(linked);
  }

  const firms = useMemo(() => subcontractors.data ?? [], [subcontractors.data]);
  const deals = useMemo(() => agreements.data ?? [], [agreements.data]);
  const claims = useMemo(() => certificates.data ?? [], [certificates.data]);

  const tiles = useMemo(() => {
    const signed = deals.filter((a) => a.status === 'active');
    const awaiting = claims.filter((c) => c.status === 'draft');
    const toBill = claims.filter((c) => c.status === 'approved');
    const holding = deals.filter((a) => a.retentionHeld > 0);
    const sum = <T,>(list: T[], get: (x: T) => number) => list.reduce((s, x) => s + get(x), 0);
    const agreementsN = (n: number) => t('contracting.sub.tiles.agreements', { n: f.number(n) });
    const certificatesN = (n: number) => t('contracting.sub.tiles.certificates', { n: f.number(n) });
    return [
      {
        label: t('contracting.sub.tiles.signed'),
        value: f.money(sum(signed, (a) => a.value)),
        sub: agreementsN(signed.length)
      },
      {
        label: t('contracting.sub.tiles.awaiting'),
        value: f.money(sum(awaiting, (c) => c.figures.net)),
        sub: certificatesN(awaiting.length)
      },
      {
        label: t('contracting.sub.tiles.toBill'),
        value: f.money(sum(toBill, (c) => c.figures.total)),
        sub: certificatesN(toBill.length)
      },
      {
        label: t('contracting.sub.tiles.retention'),
        value: f.money(sum(holding, (a) => a.retentionHeld)),
        sub: agreementsN(holding.length)
      }
    ];
  }, [deals, claims, t, f]);

  return (
    <div className={page}>
      <PageHeader title={t('contracting.sub.title')} description={t('contracting.sub.subtitle')} />
      <StatTiles tiles={tiles} isLoading={agreements.isLoading || certificates.isLoading} />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'subcontractors', label: t('contracting.sub.tabs.subcontractors'), count: firms.length },
          { id: 'agreements', label: t('contracting.sub.tabs.agreements'), count: deals.length },
          { id: 'certificates', label: t('contracting.sub.tabs.certificates'), count: claims.length }
        ]}
      />
      {tab === 'subcontractors' && (
        <SubcontractorsTab
          rows={subcontractors.data}
          agreements={deals}
          isLoading={subcontractors.isLoading}
          isError={subcontractors.isError}
          onRetry={() => void subcontractors.refetch()}
        />
      )}
      {tab === 'agreements' && (
        <AgreementsTab
          rows={agreements.data}
          subcontractors={firms}
          certificates={claims}
          isLoading={agreements.isLoading}
          isError={agreements.isError}
          onRetry={() => void agreements.refetch()}
        />
      )}
      {tab === 'certificates' && (
        <SubcontractCertificatesTab
          rows={certificates.data}
          agreements={deals}
          subcontractors={firms}
          isLoading={certificates.isLoading}
          isError={certificates.isError}
          onRetry={() => void certificates.refetch()}
        />
      )}
    </div>
  );
}
