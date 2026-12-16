import { lazy, Suspense, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { cn } from '../../lib/cn';
import { page } from '../../lib/layout';
import { isSettingsSection, settingsSections, type SettingsSectionId } from './sections';

const sectionPages: Record<SettingsSectionId, ComponentType> = {
  company: lazy(() => import('./sections/CompanySection')),
  users: lazy(() => import('./sections/UsersSection')),
  lists: lazy(() => import('./sections/ListsSection')),
  templates: lazy(() => import('./sections/TemplatesSection')),
  documentTemplates: lazy(() => import('./sections/DocumentTemplatesSection')),
  srfForms: lazy(() => import('./sections/SrfFormsSection')),
  targets: lazy(() => import('./sections/TargetsSection')),
  approvals: lazy(() => import('./sections/ApprovalsSection')),
  automation: lazy(() => import('./sections/AutomationSection')),
  ai: lazy(() => import('./sections/AiSection')),
  service: lazy(() => import('./sections/ServiceSection')),
  finance: lazy(() => import('./sections/FinanceSection')),
  integrations: lazy(() => import('./sections/IntegrationsSection')),
  features: lazy(() => import('./sections/FeaturesSection')),
  security: lazy(() => import('./sections/SecuritySection')),
  dataImport: lazy(() => import('./sections/DataImportSection')),
  audit: lazy(() => import('./sections/AuditSection'))
};

/** Settings: a menu of sections on the side, the chosen section beside it. Each section has its own address. */
export function SettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const segment = useRouterState({ select: (s) => s.location.pathname.split('/')[3] ?? null });
  const section: SettingsSectionId = isSettingsSection(segment) ? segment : 'company';
  const setSection = (id: SettingsSectionId) =>
    void navigate({ to: '/insights/settings/$section', params: { section: id } });
  const Section = sectionPages[section];

  return (
    <div className={page}>
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} />
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label={t('settings.title')} className="space-y-1">
          {settingsSections.map(({ id, icon: Icon }) => {
            const active = id === section;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setSection(id)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-start transition-colors',
                  active
                    ? 'border-accent bg-elevated shadow-sm'
                    : 'border-transparent text-fg-muted hover:bg-surface-2 hover:text-fg'
                )}
              >
                <Icon className={cn('mt-0.5 size-4 shrink-0', active ? 'text-accent' : 'text-fg-subtle')} />
                <span className="min-w-0">
                  <span className={cn('block text-sm', active ? 'font-semibold text-fg' : 'font-medium')}>
                    {t(`settings.section.${id}.title`)}
                  </span>
                  <span className="block text-xs text-fg-subtle">{t(`settings.section.${id}.hint`)}</span>
                </span>
              </button>
            );
          })}
        </nav>
        <section aria-label={t(`settings.section.${section}.title`)} className="min-w-0">
          <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
            <Section />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
