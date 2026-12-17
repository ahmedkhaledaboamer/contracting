import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, ChevronsDownUpIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, XIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { collapseAllNavGroups, setMobileNav, setNavGroupOpen, toggleSidebar } from '../../store/uiSlice';
import { findNavGroup, findNavItem, navGroups, type NavGroup, type NavItem } from '../../config/navigation';
import { departmentById } from '../../config/departments';
import { usePermission } from '../../hooks/usePermission';
import { useSettings } from '../../hooks/useLookups';
import { useFormat } from '../../lib/format';
import { cn } from '../../lib/cn';
import { usePendingApprovals } from '../../features/workspace/hooks/usePendingApprovals';
import { useInventory } from '../../features/operations/api';
import { isLowStock } from '../../utils/stock';
import { MenuItem, MenuLabel, Popover } from '../ui/Popover';
import { BrandLogo, BrandMark } from './BrandMark';
import { APP_NAME, hasBrandLogo, letterhead } from '../../config/brand';

function isActive(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/';
  return pathname === to || pathname.startsWith(`${to}/`);
}

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface VisibleItem extends NavItem {
  badge?: number;
}

interface VisibleGroup extends Omit<NavGroup, 'items'> {
  items: VisibleItem[];
  /** Sum of the item badges, shown on the header while the section is closed. */
  badge: number;
  containsActive: boolean;
}

/** Groups and items the current role can see, with badge counts. Uses the same canNav check as before. */
function useVisibleGroups(pathname: string): VisibleGroup[] {
  const { canNav } = usePermission();
  const { features } = useSettings();
  const pending = usePendingApprovals();
  // Only roles that see the stock alerts screen load balances (engineers must never receive them).
  const lowStock = (useInventory({ enabled: canNav('stock-alerts') }).data ?? []).filter(isLowStock).length;
  return useMemo(
    () =>
      navGroups
        .map((g) => {
          const items = g.items
            .filter((i) => canNav(i.id) && (!i.setting || features[i.setting]))
            .map((i) => {
              const count = i.id === 'approvals' ? pending : i.id === 'stock-alerts' ? lowStock : 0;
              return { ...i, badge: count > 0 ? count : undefined };
            });
          return {
            ...g,
            items,
            badge: items.reduce((sum, i) => sum + (i.badge ?? 0), 0),
            containsActive: items.some((i) => isActive(i.to, pathname))
          };
        })
        .filter((g) => g.items.length > 0),
    [canNav, features, pending, lowStock, pathname]
  );
}

/** Department sections fold; the workspace group (no department) always stays open. */
const isCollapsible = (g: Pick<NavGroup, 'dept'>) => g.dept !== null;

function NavLinkItem({
  item,
  pathname,
  collapsed,
  onNavigate
}: {
  item: VisibleItem;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { isExec } = usePermission();
  const active = isActive(item.to, pathname);
  const Icon = item.icon;
  const label = item.id === 'dashboard' && !isExec ? t('nav.myWork') : f.l(item.label);
  return (
    <li>
      <Link
        to={item.to}
        onClick={onNavigate}
        title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group relative flex h-8 items-center gap-2.5 rounded-lg px-2 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-offset-[-2px]',
          active
            ? 'bg-sidebar-active text-sidebar-fg ring-1 ring-inset ring-sidebar-ring before:absolute before:inset-y-1.5 before:start-0 before:w-0.5 before:rounded-full before:bg-sidebar-marker'
            : 'text-sidebar-fg-muted hover:bg-sidebar-hover hover:text-sidebar-fg',
          collapsed && 'justify-center px-0'
        )}
      >
        <Icon
          className={cn(
            'size-4 shrink-0 transition-colors',
            active ? 'text-sidebar-icon-active' : 'text-sidebar-fg-subtle group-hover:text-sidebar-fg-muted'
          )}
        />
        {!collapsed && <span className="truncate">{label}</span>}
        {item.badge !== undefined && !collapsed && (
          <span className="ms-auto rounded-full bg-sidebar-badge px-1.5 text-[11px] font-semibold text-sidebar-badge-fg tabular-nums">
            {f.number(item.badge)}
          </span>
        )}
        {item.badge !== undefined && collapsed && (
          <span className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-sidebar-marker" />
        )}
      </Link>
    </li>
  );
}

/** One department in the expanded sidebar: a header button that folds its items. */
function NavSection({
  group,
  open,
  pathname,
  onNavigate
}: {
  group: VisibleGroup;
  open: boolean;
  pathname: string;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const baseId = useId();
  const headerId = `${baseId}-header`;
  const nameId = `${baseId}-name`;
  const panelId = `${baseId}-items`;
  const sectionRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  const name = f.l(group.label);
  const dot = group.dept ? departmentById[group.dept].dot : undefined;
  const flagActive = !open && group.containsActive;

  // Bring a newly opened section into view once it has finished expanding.
  useEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opened) return undefined;
    const reduce = prefersReducedMotion();
    const timer = window.setTimeout(
      () => sectionRef.current?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }),
      reduce ? 0 : 200
    );
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <div ref={sectionRef}>
      <button
        id={headerId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t(open ? 'nav.collapseSection' : 'nav.expandSection', { name })}
        onClick={() => dispatch(setNavGroupOpen({ id: group.id, open: !open }))}
        className={cn(
          'relative flex h-7 w-full items-center gap-2 rounded-md ps-2 pe-1.5 text-[11px] font-medium uppercase tracking-wider transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg',
          flagActive ? 'text-sidebar-fg' : 'text-sidebar-fg-subtle',
          flagActive &&
            'before:absolute before:inset-y-1.5 before:start-0 before:w-0.5 before:rounded-full before:bg-sidebar-marker'
        )}
      >
        {dot && <span className={cn('size-1.5 shrink-0 rounded-full', dot)} aria-hidden />}
        <span id={nameId} className="min-w-0 flex-1 truncate text-start">
          {name}
        </span>
        {!open && group.badge > 0 && (
          <span className="rounded-full bg-sidebar-badge px-1.5 text-[10.5px] font-semibold normal-case tracking-normal text-sidebar-badge-fg tabular-nums">
            {f.number(group.badge)}
          </span>
        )}
        <ChevronRightIcon
          aria-hidden
          className={cn(
            'size-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none rtl:-scale-x-100',
            open && 'rotate-90 rtl:-rotate-90'
          )}
        />
      </button>
      <div
        id={panelId}
        role="group"
        aria-labelledby={nameId}
        inert={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <ul className="space-y-0.5 pb-2 pt-0.5">
            {group.items.map((item) => (
              <NavLinkItem key={item.id} item={item} pathname={pathname} collapsed={false} onNavigate={onNavigate} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** One department in the icon-only sidebar: an icon that opens a flyout with the department's items. */
function NavFlyout({ group, pathname }: { group: VisibleGroup; pathname: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { isExec } = usePermission();
  const navigate = useNavigate();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [placement, setPlacement] = useState<CSSProperties>({});
  const name = f.l(group.label);
  const Icon = group.icon ?? (group.dept ? departmentById[group.dept].icon : ChevronRightIcon);

  /** The sidebar scrolls and clips its content, so the flyout is placed with fixed coordinates beside the icon. */
  const place = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const rtl = document.documentElement.dir === 'rtl';
    const side = rtl ? { right: window.innerWidth - rect.left + 8 } : { left: rect.right + 8 };
    const lowerHalf = rect.top > window.innerHeight / 2;
    const vertical = lowerHalf
      ? { bottom: window.innerHeight - rect.bottom, maxHeight: rect.bottom - 8 }
      : { top: rect.top, maxHeight: window.innerHeight - rect.top - 8 };
    setPlacement({ position: 'fixed', marginTop: 0, overflowY: 'auto', ...side, ...vertical });
  };

  return (
    <Popover
      align="start"
      style={placement}
      trigger={({ open, toggle }) => (
        <button
          ref={buttonRef}
          type="button"
          title={name}
          aria-label={t('nav.sectionMenu', { name })}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => {
            if (!open) place();
            toggle();
          }}
          className={cn(
            'relative flex h-8 w-12 items-center justify-center rounded-lg transition-colors duration-150',
            group.containsActive
              ? 'bg-sidebar-active text-sidebar-icon-active ring-1 ring-inset ring-sidebar-ring before:absolute before:inset-y-1.5 before:start-0 before:w-0.5 before:rounded-full before:bg-sidebar-marker'
              : 'text-sidebar-fg-subtle hover:bg-sidebar-hover hover:text-sidebar-fg-muted',
            open && !group.containsActive && 'bg-sidebar-active text-sidebar-fg'
          )}
        >
          <Icon className="size-4 shrink-0" />
          {group.badge > 0 && <span className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-sidebar-marker" />}
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuLabel>{name}</MenuLabel>
          {group.items.map((item) => {
            const ItemIcon = item.icon;
            return (
              <MenuItem
                key={item.id}
                icon={<ItemIcon />}
                active={isActive(item.to, pathname)}
                hint={item.badge !== undefined ? f.number(item.badge) : undefined}
                onClick={() => {
                  close();
                  void navigate({ to: item.to });
                }}
              >
                {item.id === 'dashboard' && !isExec ? t('nav.myWork') : f.l(item.label)}
              </MenuItem>
            );
          })}
        </>
      )}
    </Popover>
  );
}

function SidebarContent({
  collapsed,
  onNavigate,
  onClose
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navOpen = useAppSelector((s) => s.ui.navOpen);
  const groups = useVisibleGroups(pathname);
  const fixed = groups.filter((g) => !isCollapsible(g));
  const sections = groups.filter(isCollapsible);
  const anyOpen = sections.some((g) => navOpen[g.id]);

  return (
    <div className="relative isolate flex h-full flex-col">
      {/* Light mode: the letterhead watermark (the infinity mark), very faint, at the foot of the violet panel. */}
      {!collapsed && letterhead && (
        <img
          src={letterhead.watermark}
          alt=""
          aria-hidden
          draggable={false}
          className="pointer-events-none absolute inset-x-5 bottom-16 -z-10 opacity-[0.08] select-none dark:hidden"
        />
      )}
      {/* Brand header: the logo sits centred on the sidebar surface with no panel behind it, in both themes.
          It is the same height as the top bar so the two bottom borders line up. In light mode a gold rule with a
          dot at its end runs under the logo, like the gold rules beside CONTRACTING in the logo. */}
      <div className="relative flex h-14 shrink-0 items-center justify-center border-b border-sidebar-line px-4">
        {collapsed && <BrandMark />}
        {!collapsed && hasBrandLogo && <BrandLogo className="h-9" />}
        {!collapsed && !hasBrandLogo && (
          <div className="min-w-0 text-center">
            <p className="truncate text-sm font-semibold tracking-tight text-sidebar-fg">{APP_NAME}</p>
            <p className="truncate text-[11px] text-sidebar-fg-subtle">{t('app.tagline')}</p>
          </div>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="absolute end-3 rounded-md p-1.5 text-sidebar-fg-subtle hover:bg-sidebar-active"
          >
            <XIcon className="size-4" />
          </button>
        )}
        <span aria-hidden className="sidebar-rule absolute -bottom-px start-0 h-0.5 w-3/5 dark:hidden" />
      </div>

      <nav aria-label={t('nav.main')} className={cn('flex-1 overflow-y-auto py-4', collapsed ? 'px-2' : 'px-3')}>
        {fixed.map((g) => (
          <ul key={g.id} className="mb-4 space-y-0.5">
            {g.items.map((item) => (
              <NavLinkItem
                key={item.id}
                item={item}
                pathname={pathname}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            ))}
          </ul>
        ))}
        {collapsed ? (
          <>
            {sections.length > 0 && <div className="mx-auto mb-2 h-px w-6 bg-sidebar-line" />}
            <div className="space-y-0.5">
              {sections.map((g) => (
                <NavFlyout key={g.id} group={g} pathname={pathname} />
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-0.5">
            {sections.map((g) => (
              <NavSection
                key={g.id}
                group={g}
                open={Boolean(navOpen[g.id])}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        )}
      </nav>

      {!onClose && (
        <div className="flex shrink-0 items-center gap-1 border-t border-sidebar-line p-2">
          <button
            type="button"
            onClick={() => dispatch(toggleSidebar())}
            aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            className={cn(
              'flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 text-[13px] text-sidebar-fg-subtle transition-colors hover:bg-sidebar-active hover:text-sidebar-fg',
              collapsed && 'justify-center px-0'
            )}
          >
            {collapsed ? (
              <PanelLeftOpenIcon className="size-4 rtl:-scale-x-100" />
            ) : (
              <PanelLeftCloseIcon className="size-4 rtl:-scale-x-100" />
            )}
            {!collapsed && t('nav.collapse')}
          </button>
          {!collapsed && anyOpen && (
            <button
              type="button"
              onClick={() => dispatch(collapseAllNavGroups())}
              aria-label={t('nav.collapseAllSections')}
              title={t('nav.collapseAllSections')}
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-sidebar-fg-subtle transition-colors hover:bg-sidebar-active hover:text-sidebar-fg"
            >
              <ChevronsDownUpIcon className="size-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Opens the section that holds the current page on first load and whenever navigation moves into another
 * section, however it happened (link, command palette, back / forward). It never closes a section.
 */
function useOpenActiveSection() {
  const dispatch = useAppDispatch();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const item = findNavItem(pathname);
  const group = item ? findNavGroup(item.id) : undefined;
  const sectionId = group && isCollapsible(group) ? group.id : undefined;
  const last = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (sectionId === last.current) return;
    last.current = sectionId;
    if (sectionId) dispatch(setNavGroupOpen({ id: sectionId, open: true }));
  }, [sectionId, dispatch]);
}

export function Sidebar() {
  const dispatch = useAppDispatch();
  const collapsed = useAppSelector((s) => s.ui.sidebarCollapsed);
  const mobileOpen = useAppSelector((s) => s.ui.mobileNavOpen);
  const isRtl = useAppSelector((s) => s.ui.language === 'ar');
  const close = () => dispatch(setMobileNav(false));
  useOpenActiveSection();

  return (
    <>
      <aside
        className={cn(
          'sidebar-brand hidden shrink-0 border-e border-sidebar-line transition-[width] duration-200 lg:block',
          collapsed ? 'w-[64px]' : 'w-[256px]'
        )}
      >
        <SidebarContent collapsed={collapsed} />
      </aside>
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              className="absolute inset-0 bg-zinc-950/40"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
            />
            <motion.aside
              initial={{ x: isRtl ? '100%' : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '100%' : '-100%' }}
              transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
              className="sidebar-brand absolute inset-y-0 start-0 w-[280px] border-e border-sidebar-line shadow-pop"
            >
              <SidebarContent collapsed={false} onNavigate={close} onClose={close} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
