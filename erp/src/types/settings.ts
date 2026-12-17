import type { Holiday } from '../config/settingsDefaults';
import type { L } from './domain';

/* ---------- Fixed lists ---------- */

export type FixedListId =
  | 'pipelineStages'
  | 'leadSources'
  | 'projectTypes'
  | 'systems'
  | 'lossReasons'
  | 'delayCauses'
  | 'ticketCategories'
  | 'leaveTypes'
  | 'employeeDocTypes'
  | 'projectDocTypes'
  | 'expenseCategories'
  | 'units'
  | 'tags'
  | 'costCentres';

/** What reaching a pipeline stage means for the deal. */
export type StageKind = 'open' | 'won' | 'lost' | 'parked';

/** What a deal needs before it can move into a stage. */
export type StageRequirement = 'none' | 'nextStep' | 'survey' | 'approvedBoq' | 'lossReason' | 'signedContract';

export interface ListItem {
  /** Stable id stored on records. Built-in items keep the id the system uses. */
  id: string;
  label: L;
  color?: string;
  /** Inactive items stay on old records but can't be picked for new ones. */
  active: boolean;
  /** The system depends on it: it can be renamed, recoloured and reordered, never deleted. */
  builtIn?: boolean;
  /** A workflow step or check needs it, so it can't be deactivated either. */
  required?: boolean;
  /** Pipeline stages only. */
  kind?: StageKind;
  requires?: StageRequirement;
  /** Pipeline stages only: weights the deal value in the forecast (0–100). */
  probability?: number;
  /** STR-05: units only: the decimal places a stock quantity in it may have (0–3). */
  decimals?: number;
}

export type FixedLists = Record<FixedListId, ListItem[]>;

export interface ListItemChanges {
  label?: L;
  color?: string;
  active?: boolean;
  kind?: StageKind;
  requires?: StageRequirement;
  probability?: number;
  decimals?: number;
}

/* ---------- Message and document templates ---------- */

export type TemplateChannel = 'email' | 'sms' | 'document';

export type TemplateUse =
  | 'signingLink'
  | 'paymentLink'
  | 'installmentBefore'
  | 'installmentDue'
  | 'installmentOverdue'
  | 'surveyFollowUp'
  | 'quotationSent'
  | 'handoverLink'
  | 'ticketConfirmation'
  | 'amcRenewal'
  | 'quotationTerms'
  | 'contractTerms'
  | 'handoverText'
  | 'invoiceNotes';

export interface MessageTemplate {
  id: string;
  channel: TemplateChannel;
  usedFor: TemplateUse;
  name: string;
  /** Email only. */
  subject?: L;
  body: L;
  /** The one used when the system sends this kind of message on this channel. */
  isDefault: boolean;
  active: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export type TemplateInput = Omit<MessageTemplate, 'id' | 'updatedAt' | 'updatedBy'>;

/** A real record whose values fill the template preview. */
export interface TemplateSample {
  id: string;
  label: string;
  /** Values per language: names and dates differ between English and Arabic. */
  values: { en: Record<string, string>; ar: Record<string, string> };
}

export interface TemplateTestSend {
  templateId: string;
  channel: TemplateChannel;
  to: string;
  at: string;
  by: string;
}

/* ---------- Sales targets ---------- */

export type TargetMeasure =
  'newLeads' | 'followUps' | 'surveys' | 'quotationsSent' | 'dealsWon' | 'wonValue' | 'collections';

export type TargetValues = Record<TargetMeasure, number>;

/** Targets an engineer has for one month (YYYY-MM) instead of the defaults. */
export interface OwnTargets {
  engineerId: string;
  month: string;
  values: TargetValues;
}

export interface SalesTargetSettings {
  defaults: TargetValues;
  own: OwnTargets[];
  /** Suggested defaults from the last months' results per engineer. */
  recommended: TargetValues;
}

/* ---------- Working rules ---------- */

export interface AppSettings {
  allowMixedProjects: boolean;
  /**
   * Working hours (24h clock) and working days (Sunday = 0); UAE: Monday to Friday, 08:00–17:00. ROL-05: a working
   * weekday may keep hours of its own (`days`, e.g. Friday 08:00–13:00).
   */
  businessHours: {
    start: number;
    end: number;
    weekdays: number[];
    days?: Partial<Record<number, { start: number; end: number }>>;
  };
  slaHours: { critical: number; high: number; medium: number; low: number };
  /** Public holidays: SLA clocks skip them like a weekend. */
  holidays: Holiday[];
  /** Preventive visits a year offered by default on a new AMC. */
  amcVisitsPerYear: number;
}
