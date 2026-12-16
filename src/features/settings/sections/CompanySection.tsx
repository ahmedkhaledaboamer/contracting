import { useMemo, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ImageUpIcon, SaveIcon, Trash2Icon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { branches } from '../../../config/cities';
import { departments } from '../../../config/departments';
import type { CompanyProfile } from '../../../data/systemSettings';
import { useEmployeeById, useEmployeeList, useFeature } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText as apiErrorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { cn } from '../../../lib/cn';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/validation';
import { readUpload } from '../../../utils/readUpload';
import { insightsRepository } from '../../insights/repository';
import { SettingsCard } from '../components/SettingsCard';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { companyProfileErrors, formatIban, MAX_LOGO_BYTES, type CompanyProfileInput } from '../rules';
import { useCompanyProfileQuery } from '../useCompanyProfile';

const toInput = (p: CompanyProfile): CompanyProfileInput => ({
  legalName: { ...p.legalName },
  tradeLicence: p.tradeLicence,
  trn: p.trn,
  address: { ...p.address },
  phone: p.phone,
  email: p.email,
  website: p.website,
  logo: p.logo,
  bankName: p.bankName,
  iban: formatIban(p.iban),
  swift: p.swift,
  invoiceFooter: p.invoiceFooter,
  quotationTerms: { en: p.quotationTerms?.en ?? '', ar: p.quotationTerms?.ar ?? '' },
  fiscalYearStartMonth: p.fiscalYearStartMonth,
  defaultLanguage: p.defaultLanguage
});

/** Settings › Company profile: the legal entity on documents, plus the branches and departments. */
export default function CompanySection() {
  const { t } = useTranslation();
  const profile = useCompanyProfileQuery();
  return (
    <div className="space-y-6">
      {profile.isError ? (
        <SettingsCard title={t('settings.section.company.title')}>
          <ErrorState onRetry={() => void profile.refetch()} />
        </SettingsCard>
      ) : profile.data ? (
        <CompanyForm key={profile.data.updatedAt ?? 'seed'} profile={profile.data} />
      ) : (
        <Skeleton className="h-96 w-full rounded-2xl" />
      )}
      <BranchesAndDepartments />
    </div>
  );
}

type TextKey = 'tradeLicence' | 'trn' | 'phone' | 'email' | 'website' | 'bankName' | 'iban' | 'swift';

function CompanyForm({ profile }: { profile: CompanyProfile }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const canEdit = mayCall(role, 'insights', 'setCompanyProfile', false);
  const save = useCommand(insightsRepository.setCompanyProfile);
  const [values, setValues] = useState<CompanyProfileInput>(() => toInput(profile));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const months = useMemo(() => {
    const format = new Intl.DateTimeFormat(f.locale, { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => format.format(new Date(Date.UTC(2026, i, 1))));
  }, [f.locale]);

  const err = (path: string) => (errors[path] ? errorText(t, errors[path]) : undefined);
  const set = (patch: Partial<CompanyProfileInput>, ...paths: string[]) => {
    setValues((v) => ({ ...v, ...patch }));
    if (paths.some((p) => errors[p]))
      setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !paths.includes(k))));
  };
  const text = (key: TextKey, label: string, options: { hint?: string; mono?: boolean; type?: string } = {}) => (
    <Field label={label} htmlFor={`company-${key}`} error={err(key)} hint={options.hint} required={key !== 'website'}>
      <Input
        id={`company-${key}`}
        type={options.type ?? 'text'}
        dir={options.mono || options.type ? 'ltr' : undefined}
        className={options.mono ? 'font-mono' : undefined}
        value={values[key]}
        disabled={!canEdit}
        invalid={Boolean(errors[key])}
        onChange={(e) => set({ [key]: e.target.value }, key)}
      />
    </Field>
  );
  const both = (key: 'legalName' | 'address', label: string) =>
    (['en', 'ar'] as const).map((lang) => (
      <Field
        key={lang}
        label={`${label} (${t(`settings.company.lang.${lang}`)})`}
        htmlFor={`company-${key}-${lang}`}
        error={err(`${key}.${lang}`)}
        required
      >
        <Input
          id={`company-${key}-${lang}`}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          value={values[key][lang]}
          disabled={!canEdit}
          invalid={Boolean(errors[`${key}.${lang}`])}
          onChange={(e) => set({ [key]: { ...values[key], [lang]: e.target.value } }, `${key}.${lang}`)}
        />
      </Field>
    ));

  const pickLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      setErrors((x) => ({ ...x, logo: 'settings.company.err.logoSize' }));
      return;
    }
    const upload = await readUpload(file);
    set({ logo: upload.dataUrl }, 'logo');
  };

  const submit = () => {
    const found = companyProfileErrors(values);
    setErrors(found);
    if (Object.keys(found).length) {
      toast.error(t('settings.company.fixErrors'));
      return;
    }
    save.mutate(values, {
      onSuccess: () => toast.success(t('settings.company.saved')),
      onError: (error) => toast.error(apiErrorText(t, error))
    });
  };

  const lastChange = profile.updatedAt
    ? t('settings.lastChange', {
        date: f.date(profile.updatedAt),
        name: f.l(employeeById(profile.updatedBy ?? '')?.name) || profile.updatedBy
      })
    : undefined;

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
      <SettingsCard
        title={t('settings.company.legal')}
        description={lastChange ?? t('settings.company.legalHint')}
        actions={
          canEdit && (
            <Button type="submit" variant="primary" size="sm" icon={<SaveIcon />} loading={save.isPending}>
              {t('common.save')}
            </Button>
          )
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {both('legalName', t('settings.company.legalName'))}
          {text('tradeLicence', t('settings.company.tradeLicence'), { mono: true })}
          {text('trn', t('settings.company.trn'), { mono: true, hint: t('settings.company.trnHint') })}
          {both('address', t('settings.company.address'))}
        </div>
      </SettingsCard>

      <SettingsCard title={t('settings.company.contact')} description={t('settings.company.contactHint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('phone', t('settings.company.phone'), { type: 'tel', hint: t('settings.company.phoneHint') })}
          {text('email', t('settings.company.email'), { type: 'email' })}
          {text('website', t('settings.company.website'), { type: 'url' })}
          <Field label={t('settings.company.logo')} error={err('logo')} hint={t('settings.company.logoHint')}>
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-28 items-center justify-center overflow-hidden rounded-lg border border-line bg-white">
                {values.logo ? (
                  <img
                    src={values.logo}
                    alt={t('settings.company.logo')}
                    className="max-h-10 max-w-24 object-contain"
                  />
                ) : (
                  <ImageUpIcon className="size-5 text-fg-subtle" />
                )}
              </span>
              <label
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] text-fg shadow-card hover:bg-surface-2',
                  !canEdit && 'pointer-events-none opacity-60'
                )}
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  className="sr-only"
                  disabled={!canEdit}
                  aria-label={t('settings.company.uploadLogo')}
                  onChange={(e) => void pickLogo(e)}
                />
                {t('settings.company.uploadLogo')}
              </label>
              {values.logo && canEdit && (
                <Button
                  size="iconSm"
                  variant="ghost"
                  aria-label={t('settings.company.removeLogo')}
                  onClick={() => set({ logo: '' }, 'logo')}
                >
                  <Trash2Icon />
                </Button>
              )}
            </div>
          </Field>
        </div>
      </SettingsCard>

      <SettingsCard title={t('settings.company.bank')} description={t('settings.company.bankHint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('bankName', t('settings.company.bankName'))}
          {text('swift', t('settings.company.swift'), { mono: true })}
          {text('iban', t('settings.company.iban'), { mono: true, hint: t('settings.company.ibanHint') })}
          <Field
            label={t('settings.company.invoiceFooter')}
            htmlFor="company-footer"
            error={err('invoiceFooter')}
            className="sm:col-span-2"
          >
            <Textarea
              id="company-footer"
              rows={2}
              value={values.invoiceFooter}
              disabled={!canEdit}
              onChange={(e) => set({ invoiceFooter: e.target.value }, 'invoiceFooter')}
            />
          </Field>
        </div>
      </SettingsCard>

      <SettingsCard title={t('settings.company.terms')} description={t('settings.company.termsHint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {(['en', 'ar'] as const).map((lang) => (
            <Field
              key={lang}
              label={t(`settings.company.lang.${lang}`)}
              htmlFor={`company-terms-${lang}`}
              error={err(`quotationTerms.${lang}`)}
            >
              <Textarea
                id={`company-terms-${lang}`}
                rows={6}
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                value={values.quotationTerms[lang]}
                disabled={!canEdit}
                onChange={(e) =>
                  set(
                    { quotationTerms: { ...values.quotationTerms, [lang]: e.target.value } },
                    `quotationTerms.${lang}`
                  )
                }
              />
            </Field>
          ))}
        </div>
      </SettingsCard>

      <SettingsCard title={t('settings.company.regional')} description={t('settings.company.regionalHint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.company.fiscalYear')} htmlFor="company-fiscal">
            <Select
              id="company-fiscal"
              value={String(values.fiscalYearStartMonth)}
              disabled={!canEdit}
              onChange={(e) => set({ fiscalYearStartMonth: Number(e.target.value) })}
            >
              {months.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('settings.company.language')} htmlFor="company-language">
            <Select
              id="company-language"
              value={values.defaultLanguage}
              disabled={!canEdit}
              onChange={(e) => set({ defaultLanguage: e.target.value as 'en' | 'ar' })}
            >
              <option value="en">{t('settings.company.lang.en')}</option>
              <option value="ar">{t('settings.company.lang.ar')}</option>
            </Select>
          </Field>
        </div>
      </SettingsCard>
    </form>
  );
}

/**
 * The branches and the departments, with their head count (from the old Settings tabs). The branches only while
 * Settings › Features has several on (GEN-02: one branch, many warehouses and sites).
 */
function BranchesAndDepartments() {
  const { t } = useTranslation();
  const f = useFormat();
  const employees = useEmployeeList();
  const branchesOn = useFeature('multiBranch');
  const staff = (n: number) => t('settings.company.staff', { n: f.number(n) });
  return (
    <div className={cn('grid gap-6', branchesOn && 'lg:grid-cols-2')}>
      {branchesOn && (
        <SettingsCard title={t('settings.company.branches')} description={t('settings.company.branchesHint')}>
          <ul className="-my-2 divide-y divide-line text-[13px]">
            {branches.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2.5">
                <span className="font-medium text-fg">{f.l(b.name)}</span>
                <span className="text-xs tabular-nums text-fg-subtle">
                  {staff(employees.filter((e) => e.branch === b.id).length)}
                </span>
              </li>
            ))}
          </ul>
        </SettingsCard>
      )}
      <SettingsCard title={t('settings.company.departments')} description={t('settings.company.departmentsHint')}>
        <ul className="-my-2 divide-y divide-line text-[13px]">
          {departments.map((d) => (
            <li key={d.id} className="flex items-center justify-between py-2.5">
              <span className="flex items-center gap-2 text-fg">
                <span className={cn('size-2 rounded-full', d.dot)} />
                {f.l(d.label)}
              </span>
              <span className="text-xs tabular-nums text-fg-subtle">
                {staff(employees.filter((e) => e.dept === d.id).length)}
              </span>
            </li>
          ))}
        </ul>
      </SettingsCard>
    </div>
  );
}
