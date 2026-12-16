import React from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon } from 'lucide-react';
import { findNavGroup, findNavItem } from '../../config/navigation';

import { usePermission } from '../../hooks/usePermission';
import { useFormat } from '../../lib/format';
import { useClientById } from '../../hooks/useLookups';

export function Breadcrumbs() {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const { isExec } = usePermission();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const item = findNavItem(pathname);
  const group = item ? findNavGroup(item.id) : undefined;

  const crumbs: { label: string; to?: string }[] = [];
  if (group && item?.id !== 'dashboard') crumbs.push({ label: f.l(group.label) });
  if (item) crumbs.push({ label: item.id === 'dashboard' && !isExec ? t('nav.myWork') : f.l(item.label), to: item.to });
  const clientMatch = pathname.match(/^\/clients\/([^/]+)/);
  if (clientMatch && clientById(clientMatch[1])) crumbs.push({ label: f.l(clientById(clientMatch[1])?.name) });
  if (!item && pathname === '/forbidden') crumbs.push({ label: t('errors.forbiddenShort') });

  return (
    <nav aria-label={t('nav.breadcrumbs')} className="flex min-w-0 items-center gap-1 text-[13px]">
      {crumbs.map((c, i) => {
        const last = i === crumbs.length - 1;
        return (
          <React.Fragment key={`${c.label}-${i}`}>
            {i > 0 && <ChevronRightIcon className="size-3.5 shrink-0 text-fg-subtle rtl:rotate-180" aria-hidden />}
            {c.to && !last ? (
              <Link to={c.to} className="truncate text-fg-subtle transition-colors hover:text-fg">
                {c.label}
              </Link>
            ) : (
              <span
                className={last ? 'truncate font-medium text-fg' : 'truncate text-fg-subtle'}
                aria-current={last ? 'page' : undefined}
              >
                {c.label}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
