import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BriefcaseIcon, ChevronRightIcon, FolderKanbanIcon, GaugeIcon, TimerIcon, WalletIcon } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import type { DashboardData } from '../api';
import { scopeSearch } from '../../../lib/dashboardScope';

interface Part {
  label: string;
  value: string;
  tone?: 'danger' | 'warning' | 'success';
}

const toneClass = { danger: 'text-danger', warning: 'text-warning', success: 'text-success' } as const;

/** The proposal's CEO dashboard cards (p.17): each one opens the page with the records behind it. */
export function GlanceRow({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const g = data.glance;
  const scope = scopeSearch(data.scope);
  const cards: {
    id: string;
    icon: LucideIcon;
    title: string;
    to: string;
    search?: object;
    parts: Part[];
    note?: string;
  }[] = [
    {
      id: 'pipeline',
      icon: BriefcaseIcon,
      title: t('dashboard.glance.pipeline'),
      to: '/sales/pipeline',
      search: scope,
      parts: [
        { label: t('dashboard.glance.new'), value: f.number(g.pipeline.new) },
        { label: t('dashboard.glance.negotiation'), value: f.number(g.pipeline.negotiation) },
        { label: t('dashboard.glance.won'), value: f.number(g.pipeline.won), tone: 'success' }
      ]
    },
    {
      id: 'collections',
      icon: WalletIcon,
      title: t('dashboard.glance.collections'),
      to: '/finance/receivables',
      search: scope,
      parts: [
        { label: t('dashboard.glance.received'), value: f.money(g.collections.received, { compact: true }) },
        {
          label: t('dashboard.glance.outstanding'),
          value: f.money(g.collections.outstanding, { compact: true }),
          tone: 'warning'
        }
      ],
      // The receivables basis: issued invoices, not signed contract value (requirements v0.2, items to investigate).
      note: t('dashboard.glance.collectionsBasis')
    },
    {
      id: 'projects',
      icon: FolderKanbanIcon,
      title: t('dashboard.glance.projects'),
      to: '/projects',
      search: scope,
      parts: [
        { label: t('dashboard.glance.open'), value: f.number(g.projects.open) },
        { label: t('dashboard.glance.delayed'), value: f.number(g.projects.delayed), tone: 'danger' },
        { label: t('dashboard.glance.completed'), value: f.number(g.projects.completed), tone: 'success' }
      ]
    },
    {
      id: 'budget',
      icon: GaugeIcon,
      title: t('dashboard.glance.budget'),
      to: '/finance/budget',
      parts: [
        { label: t('dashboard.glance.over'), value: f.number(g.budget.over), tone: 'danger' },
        { label: t('dashboard.glance.near'), value: f.number(g.budget.near), tone: 'warning' }
      ],
      note: g.budget.top ? t('dashboard.glance.topRisk', { code: g.budget.top }) : undefined
    },
    {
      id: 'sla',
      icon: TimerIcon,
      title: t('dashboard.glance.sla'),
      to: '/service/tickets',
      parts: [
        { label: t('dashboard.glance.open'), value: f.number(g.sla.open) },
        { label: t('dashboard.glance.breached'), value: f.number(g.sla.breached), tone: 'danger' }
      ]
    }
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Link
            key={card.id}
            to={card.to}
            search={card.search}
            className="group flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-card transition-colors hover:border-line-strong"
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-fg-muted">
              <Icon className="size-4 text-accent" />
              <span className="flex-1">{card.title}</span>
              <ChevronRightIcon className="size-4 text-fg-subtle transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
            </span>
            <span className="flex flex-wrap gap-x-5 gap-y-2">
              {card.parts.map((part) => (
                <span key={part.label} className="min-w-0">
                  <span className="block text-xs text-fg-subtle">{part.label}</span>
                  <span
                    className={cn(
                      'block text-lg font-semibold tabular-nums',
                      part.tone ? toneClass[part.tone] : 'text-fg'
                    )}
                  >
                    {part.value}
                  </span>
                </span>
              ))}
            </span>
            {card.note && <span className="truncate text-xs text-fg-subtle">{card.note}</span>}
          </Link>
        );
      })}
    </div>
  );
}
