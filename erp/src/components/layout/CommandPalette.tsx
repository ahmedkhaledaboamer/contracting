import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  Building2Icon,
  CornerDownLeftIcon,
  FileTextIcon,
  LanguagesIcon,
  MoonIcon,
  SearchIcon,
  SearchXIcon,
  UserIcon,
  WorkflowIcon,
  type LucideIcon
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { setCommandOpen, setTheme, toggleLanguage } from '../../store/uiSlice';
import { useOpenQuickForm, useQuickForms } from '../../hooks/useQuickForms';
import { quickFormIcons } from './quickFormIcons';
import { navItems } from '../../config/navigation';

import { usePermission } from '../../hooks/usePermission';
import { useFormat } from '../../lib/format';
import { visibleCases } from '../../utils/workflow';
import { cn } from '../../lib/cn';
import {
  useClientById,
  useClientList,
  useDealList,
  useEmployeeList,
  useWorkflowCaseList,
  useSettings
} from '../../hooks/useLookups';
import { APP_NAME } from '../../config/brand';
import { clientSearchText, matchesSearch } from '../../lib/search';
interface CmdItem {
  id: string;
  group: string;
  label: string;
  sub?: string;
  icon: LucideIcon;
  run: () => void;
}
const focusOnMount = (el: HTMLInputElement | null) => el?.focus();

export function CommandPalette() {
  const clients = useClientList();
  const deals = useDealList();
  const clientById = useClientById();
  const workflowCases = useWorkflowCaseList();
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const open = useAppSelector((s) => s.ui.commandOpen);
  const theme = useAppSelector((s) => s.ui.theme);
  const { canNav, role, user, ownDataOnly } = usePermission();
  const { features } = useSettings();
  // Every Quick New form the role may use is also an action here (src/config/quickCreate.ts).
  const quickForms = useQuickForms();
  const openQuickForm = useOpenQuickForm();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const close = () => {
    dispatch(setCommandOpen(false));
    setQuery('');
    setActive(0);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        dispatch(setCommandOpen(!open));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dispatch]);
  const items = useMemo<CmdItem[]>(() => {
    const q = query.trim().toLowerCase();
    // Text, or a phone number in any format (spaces, +971 or 0, Arabic digits).
    const match = (...values: string[]) => !q || values.some((v) => matchesSearch(v, q));
    const g = {
      actions: t('cmd.actions'),
      pages: t('cmd.pages'),
      clients: t('cmd.clients'),
      deals: t('cmd.deals'),
      cases: t('cmd.cases'),
      people: t('cmd.people')
    };
    const result: CmdItem[] = [];
    const actions: CmdItem[] = [
      ...quickForms.map((form) => ({
        id: `a-${form.id}`,
        group: g.actions,
        label: t(form.label),
        icon: quickFormIcons[form.id],
        run: () => openQuickForm(form)
      })),
      {
        id: 'a-lang',
        group: g.actions,
        label: t('language.switch'),
        icon: LanguagesIcon,
        run: () => dispatch(toggleLanguage())
      },
      {
        id: 'a-theme',
        group: g.actions,
        label: t('theme.toggle'),
        icon: MoonIcon,
        run: () => dispatch(setTheme(theme === 'dark' ? 'light' : 'dark'))
      }
    ];
    result.push(...actions.filter((a) => match(a.label)));
    navItems
      .filter((i) => canNav(i.id) && (!i.setting || features[i.setting]) && match(i.label.en, i.label.ar))
      .slice(0, q ? 6 : 4)
      .forEach((i) =>
        result.push({
          id: `p-${i.id}`,
          group: g.pages,
          label: f.l(i.label),
          icon: i.icon,
          run: () =>
            navigate({
              to: i.to
            })
        })
      );
    if (q && canNav('clients')) {
      clients
        .filter((c) => (!ownDataOnly || c.ownerId === user.id) && match(c.name.en, c.name.ar, clientSearchText(c)))
        .slice(0, 5)
        .forEach((c) =>
          result.push({
            id: `c-${c.id}`,
            group: g.clients,
            label: f.l(c.name),
            sub: c.code,
            icon: Building2Icon,
            run: () =>
              navigate({
                to: '/clients/$clientId',
                params: {
                  clientId: c.id
                }
              })
          })
        );
      deals
        .filter((d) => (!ownDataOnly || d.ownerId === user.id) && match(d.code, d.title.en, d.title.ar))
        .slice(0, 4)
        .forEach((d) =>
          result.push({
            id: `d-${d.id}`,
            group: g.deals,
            label: f.l(d.title),
            sub: `${d.code} · ${f.l(clientById(d.clientId)?.name)}`,
            icon: FileTextIcon,
            // The deal's client 360 shows its chain (survey, BOQ, quotation, contract) and opens each step.
            run: () =>
              navigate({
                to: '/clients/$clientId',
                params: {
                  clientId: d.clientId
                }
              })
          })
        );
    }
    if (q) {
      visibleCases(workflowCases, role, user.id)
        .filter((w) =>
          match(
            w.code,
            w.title.en,
            w.title.ar,
            clientById(w.clientId)?.name.en ?? '',
            clientById(w.clientId)?.name.ar ?? ''
          )
        )
        .slice(0, 4)
        .forEach((w) =>
          result.push({
            id: `w-${w.id}`,
            group: g.cases,
            label: f.l(w.title),
            sub: `${w.code} · ${f.l(clientById(w.clientId)?.name)}`,
            icon: WorkflowIcon,
            run: () =>
              navigate({
                to: '/workflow',
                search: {
                  case: w.id
                }
              })
          })
        );
      if (canNav('employees'))
        employees
          .filter((e) => match(e.name.en, e.name.ar, e.phone))
          .slice(0, 3)
          .forEach((e) =>
            result.push({
              id: `e-${e.id}`,
              group: g.people,
              label: f.l(e.name),
              sub: f.l(e.title),
              icon: UserIcon,
              run: () =>
                navigate({
                  to: '/hr/employees/$employeeId',
                  params: {
                    employeeId: e.id
                  }
                })
            })
          );
    }
    return result;
  }, [
    query,
    t,
    f,
    quickForms,
    openQuickForm,
    canNav,
    role,
    user.id,
    ownDataOnly,
    dispatch,
    navigate,
    theme,
    clients,
    deals,
    clientById,
    workflowCases,
    employees,
    features
  ]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({
      block: 'nearest'
    });
  }, [active]);
  const runItem = (item: CmdItem | undefined) => {
    if (!item) return;
    close();
    item.run();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runItem(items[active]);
    } else if (e.key === 'Escape') {
      close();
    }
  };
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[110] flex items-start justify-center p-4 pt-[12vh]">
          <motion.div
            className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[2px]"
            initial={{
              opacity: 0
            }}
            animate={{
              opacity: 1
            }}
            exit={{
              opacity: 0
            }}
            transition={{
              duration: 0.12
            }}
            onClick={close}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('search.open')}
            initial={{
              opacity: 0,
              scale: 0.98,
              y: -6
            }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0
            }}
            exit={{
              opacity: 0,
              scale: 0.98,
              y: -6
            }}
            transition={{
              duration: 0.15
            }}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-elevated shadow-pop"
          >
            <div className="flex items-center gap-3 border-b border-line px-4">
              <SearchIcon className="size-4 text-fg-subtle" />
              <input
                ref={focusOnMount}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onKeyDown}
                placeholder={t('search.paletteHint')}
                className="h-12 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
                role="combobox"
                aria-expanded="true"
                aria-controls="cmd-list"
                aria-activedescendant={items[active] ? `cmd-${items[active].id}` : undefined}
              />
              <kbd className="rounded border border-line px-1.5 text-[10px] text-fg-subtle">Esc</kbd>
            </div>
            <div ref={listRef} id="cmd-list" role="listbox" className="max-h-[360px] overflow-y-auto p-2">
              {items.length === 0 ? (
                <div className="flex flex-col items-center py-10 text-center">
                  <SearchXIcon className="size-5 text-fg-subtle" />
                  <p className="mt-2 text-sm text-fg-muted">
                    {t('search.noResults', {
                      query
                    })}
                  </p>
                </div>
              ) : (
                items.map((item, i) => {
                  const Icon = item.icon;
                  const showGroup = i === 0 || items[i - 1].group !== item.group;
                  return (
                    <React.Fragment key={item.id}>
                      {showGroup && (
                        <p className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                          {item.group}
                        </p>
                      )}
                      <button
                        id={`cmd-${item.id}`}
                        type="button"
                        role="option"
                        aria-selected={i === active}
                        data-index={i}
                        onMouseMove={() => setActive(i)}
                        onClick={() => runItem(item)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-[13px]',
                          i === active ? 'bg-surface-2 text-fg' : 'text-fg-muted'
                        )}
                      >
                        <span className="flex size-7 items-center justify-center rounded-md border border-line bg-surface">
                          <Icon className="size-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-fg">{item.label}</span>
                          {item.sub && <span className="block truncate text-xs text-fg-subtle">{item.sub}</span>}
                        </span>
                        {i === active && <CornerDownLeftIcon className="size-3.5 text-fg-subtle" />}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
            <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-fg-subtle">
              <span>↑↓ {t('search.navigate')}</span>
              <span>↵ {t('search.select')}</span>
              <span className="ms-auto">{APP_NAME}</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
