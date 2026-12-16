import type { L } from '../types/domain';
import { sellers } from '../config/company';

/* ---------- Company profile ---------- */

/**
 * The legal entity on invoices, quotations and customer pages (Settings › Company profile). Apexaora invoices
 * from one UAE entity, so there is one profile. The TRN is shared with the accounting settings (the VAT page).
 */
export interface CompanyProfile {
  legalName: L;
  tradeLicence: string;
  /** UAE Tax Registration Number: 15 digits. */
  trn: string;
  address: L;
  phone: string;
  email: string;
  website: string;
  /** The logo printed on documents, as a data URL; empty uses the product logo. */
  logo: string;
  bankName: string;
  /** UAE IBAN: AE, 2 check digits and 19 digits. */
  iban: string;
  swift: string;
  /** Printed at the foot of every tax invoice. */
  invoiceFooter: string;
  /** SAL-08: the terms printed on quotations; empty until the company writes them. */
  quotationTerms: L;
  /** 1 = January. */
  fiscalYearStartMonth: number;
  defaultLanguage: 'en' | 'ar';
  updatedAt?: string;
  updatedBy?: string;
}

export const companyProfile: CompanyProfile = {
  legalName: { ...sellers.AE.name },
  tradeLicence: 'DED-1187254',
  trn: sellers.AE.vatNumber,
  address: { ...sellers.AE.address },
  phone: '+971 4 881 2200',
  email: 'accounts@example.com',
  website: 'https://example.com',
  logo: '',
  bankName: 'Demo Bank',
  iban: 'AE070331234567890123456',
  swift: 'DEMOAEAD',
  invoiceFooter: 'Payment by bank transfer within the agreed terms. Please quote the invoice number as the reference.',
  quotationTerms: { en: '', ar: '' },
  fiscalYearStartMonth: 1,
  defaultLanguage: 'en'
};

/* ---------- Security ---------- */

export interface SecuritySettings {
  /** Signed-in users are signed out after this many minutes without activity. */
  sessionTimeoutMinutes: number;
  /** SEC-04: a sensitive action asks for the password again once the last sign-in is older than this. */
  reauthMinutes: number;
  passwordMinLength: number;
  passwordRequireNumber: boolean;
  passwordRequireSymbol: boolean;
  /** 0 = passwords never expire. */
  passwordExpiryDays: number;
  /** Failed sign-ins in a row before the account is locked for `lockoutMinutes`. */
  lockoutAttempts: number;
  lockoutMinutes: number;
  backupFrequency: 'hourly' | 'daily' | 'weekly';
}

export const securitySettings: SecuritySettings = {
  sessionTimeoutMinutes: 30,
  reauthMinutes: 5,
  passwordMinLength: 8,
  passwordRequireNumber: true,
  passwordRequireSymbol: false,
  passwordExpiryDays: 90,
  lockoutAttempts: 5,
  lockoutMinutes: 15,
  backupFrequency: 'daily'
};

/** A signed-in session, as the backend lists them. The mock keeps a few seeded ones beside the caller's own. */
export interface ActiveSession {
  id: string;
  userId: string;
  device: string;
  ip: string;
  location: L;
  startedAt: string;
  lastActiveAt: string;
  /** The session making the request. */
  current?: boolean;
}

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

export const activeSessions: ActiveSession[] = [
  {
    id: 'ses-1',
    userId: 'emp-1',
    device: 'Safari · iPhone',
    ip: '94.200.18.41',
    location: { en: 'Dubai', ar: 'دبي' },
    startedAt: minutesAgo(300),
    lastActiveAt: minutesAgo(12)
  },
  {
    id: 'ses-2',
    userId: 'emp-2',
    device: 'Chrome · Windows',
    ip: '94.200.18.52',
    location: { en: 'Dubai', ar: 'دبي' },
    startedAt: minutesAgo(180),
    lastActiveAt: minutesAgo(4)
  },
  {
    id: 'ses-3',
    userId: 'emp-13',
    device: 'Edge · Windows',
    ip: '86.98.33.17',
    location: { en: 'Abu Dhabi', ar: 'أبوظبي' },
    startedAt: minutesAgo(95),
    lastActiveAt: minutesAgo(2)
  },
  {
    id: 'ses-4',
    userId: 'emp-3',
    device: 'Chrome · Android',
    ip: '5.31.204.9',
    location: { en: 'Sharjah', ar: 'الشارقة' },
    startedAt: minutesAgo(60),
    lastActiveAt: minutesAgo(20)
  }
];

/** A database backup. The hosting runs them; Settings › Security shows the latest and can start one. */
export interface BackupEntry {
  id: string;
  at: string;
  kind: 'scheduled' | 'manual';
  by?: string;
  sizeMb: number;
  encrypted: boolean;
  /** When a copy of this backup was last restored to a test server and checked. */
  restoreTestedAt?: string;
  /** How many uploaded files it covers. */
  files?: number;
  /** The copy kept away from the server: `notConfigured` until the hosting gives a place for it. */
  offsite?: 'notConfigured' | 'copied' | 'failed';
  /** How long making it, and restoring it in the test, took. */
  seconds?: number;
  restoreSeconds?: number;
}

export const backups: BackupEntry[] = [3, 2, 1].map((days, i) => ({
  id: `bk-${i + 1}`,
  at: minutesAgo(days * 24 * 60 - 120),
  kind: 'scheduled' as const,
  sizeMb: 412 + i * 3,
  encrypted: true,
  files: 0,
  offsite: 'notConfigured' as const,
  restoreTestedAt: i === 0 ? minutesAgo(days * 24 * 60 - 180) : undefined
}));
