import { useQuery } from '@tanstack/react-query';
import { sellers } from '../../config/company';
import type { CompanyProfile } from '../../data/systemSettings';
import { companyProfileKeys } from '../../lib/api/queryKeys';
import { escapeHtml } from '../../lib/exportTable';
import { printLogoHtml } from '../../config/brand';
import { insightsRepository } from '../insights/repository';
import { formatIban } from './rules';

/**
 * Shown until the profile loads, or if it cannot: the invoicing entity from the configuration. No TRN: a tax number
 * is printed only once the real one is on file (the backend has no default either).
 */
const fallback: CompanyProfile = {
  legalName: sellers.AE.name,
  tradeLicence: '',
  trn: '',
  address: sellers.AE.address,
  phone: '',
  email: '',
  website: '',
  logo: '',
  bankName: '',
  iban: '',
  swift: '',
  invoiceFooter: '',
  quotationTerms: { en: '', ar: '' },
  fiscalYearStartMonth: 1,
  defaultLanguage: 'en'
};

/** The company profile of Settings › Company profile: the seller on invoices, quotations and customer pages. */
export function useCompanyProfileQuery() {
  return useQuery({
    queryKey: companyProfileKeys.list(),
    queryFn: ({ signal }) => insightsRepository.companyProfile(undefined, signal),
    staleTime: 5 * 60_000
  });
}

export function useCompanyProfile(): CompanyProfile {
  return useCompanyProfileQuery().data ?? fallback;
}

/** The logo at the top of a printed document: the company logo when one is uploaded, else the product logo. */
export function companyLogoHtml(profile: CompanyProfile): string {
  if (!profile.logo) return printLogoHtml();
  return (
    `<div style="margin-bottom:16px;-webkit-print-color-adjust:exact;print-color-adjust:exact">` +
    `<img src="${escapeHtml(profile.logo)}" alt="${escapeHtml(profile.legalName.en)}" style="display:block;height:48px;width:auto;object-fit:contain" /></div>`
  );
}

/** The seller block for a printed document: legal name in both languages, address, licence, TRN and contacts. */
export function sellerHtml(profile: CompanyProfile, labels: { licence: string }): string {
  const lines = [
    profile.legalName.en,
    profile.legalName.ar,
    profile.address.en,
    profile.tradeLicence && `${labels.licence} ${profile.tradeLicence}`,
    `TRN ${profile.trn}`,
    [profile.phone, profile.email, profile.website].filter(Boolean).join(' · ')
  ].filter(Boolean);
  return lines.map((line) => escapeHtml(String(line))).join('<br>');
}

/** Bank details and the footer note for the foot of an invoice. */
export function invoiceFooterHtml(profile: CompanyProfile): string {
  const bank = profile.iban
    ? `<p>${escapeHtml(profile.bankName)} · IBAN ${escapeHtml(formatIban(profile.iban))} · SWIFT ${escapeHtml(profile.swift)}</p>`
    : '';
  const note = profile.invoiceFooter ? `<p>${escapeHtml(profile.invoiceFooter)}</p>` : '';
  return bank || note ? `<div style="margin-top:24px;font-size:12px;color:#555">${bank}${note}</div>` : '';
}
