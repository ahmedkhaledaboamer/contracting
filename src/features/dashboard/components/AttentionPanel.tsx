import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BellRingIcon, ChevronRightIcon, InboxIcon, PackageIcon, ReceiptIcon, TimerIcon } from 'lucide-react';
import { Card, CardHeader } from '../../../components/ui/Card';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import type { DashboardData } from '../api';
import { scopeSearch } from '../../../lib/dashboardScope';

export function AttentionPanel({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const a = data.attention;
  const rows = [
    {
      id: 'approvals',
      icon: InboxIcon,
      label: t('dashboard.attn.approvals'),
      value: f.number(a.approvals),
      sub: t('dashboard.attn.approvalsSub'),
      cls: 'bg-primary-soft text-accent',
      to: '/approvals'
    },
    {
      id: 'invoices',
      icon: ReceiptIcon,
      label: t('dashboard.attn.overdue'),
      value: f.number(a.overdueInvoices),
      sub: f.money(a.overdueAmount, { compact: true }),
      cls: 'bg-danger-soft text-danger',
      to: '/finance/invoices',
      search: { ...scopeSearch(data.scope), status: 'overdue' }
    },
    {
      id: 'stock',
      icon: PackageIcon,
      label: t('dashboard.attn.stock'),
      value: f.number(a.lowStock),
      sub: t('dashboard.attn.stockSub'),
      cls: 'bg-warning-soft text-warning',
      to: '/store/alerts'
    },
    {
      id: 'sla',
      icon: TimerIcon,
      label: t('dashboard.attn.sla'),
      value: f.number(a.slaBreaches),
      sub: t('dashboard.attn.slaSub'),
      cls: 'bg-danger-soft text-danger',
      to: '/service/tickets',
      search: { status: 'breached' }
    }
  ];

  return (
    <Card>
      <CardHeader
        title={t('dashboard.attentionTitle')}
        subtitle={t('dashboard.attentionSub')}
        icon={<BellRingIcon className="size-4 text-warning" />}
      />
      <ul className="px-2 pb-2">
        {rows.map((r) => {
          const Icon = r.icon;
          return (
            <li key={r.id}>
              <Link
                to={r.to}
                search={'search' in r ? r.search : undefined}
                className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-surface-2/70"
              >
                <span className={cn('flex size-8 items-center justify-center rounded-lg', r.cls)}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-fg">{r.label}</span>
                  <span className="block truncate text-xs text-fg-subtle">{r.sub}</span>
                </span>
                <span className="text-lg font-semibold tabular-nums">{r.value}</span>
                <ChevronRightIcon className="size-4 text-fg-subtle transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
