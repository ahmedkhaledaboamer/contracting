import { Link, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRightIcon } from 'lucide-react';
import { canOpenLink } from '../../features/insights/notificationVisibility';
import { usePermission } from '../../hooks/usePermission';
import type { RecordLink } from './RecordDetails';

/**
 * The "Related records" block of RecordDetails; richer detail dialogs that keep their own layout use it too. Records on
 * a page the role may not open are left out.
 */
export function RecordLinks({ links: all, onNavigate }: { links: RecordLink[]; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { role } = usePermission();
  const links = all.filter((link) => canOpenLink(role, link.to));
  if (links.length === 0) return null;
  return (
    <div className="border-t border-line pt-4">
      <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('records.related')}</h3>
      <ul className="flex flex-wrap gap-2">
        {links.map((link, i) => (
          <li key={i}>
            <Link
              to={link.to}
              onClick={(e) => {
                // A plain click closes the dialog first (which may rewrite the URL), then opens the link, so the
                // close never undoes the navigation. Modified clicks (new tab) keep the browser behaviour.
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onNavigate?.();
                router.history.push(link.to);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-accent hover:bg-surface-2"
            >
              {link.label}
              <ArrowUpRightIcon className="size-3" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
