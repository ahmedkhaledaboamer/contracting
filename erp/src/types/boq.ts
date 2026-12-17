import type { BoqItem, Currency, L, ProjectType } from './domain';
import type { BoqDocStatus } from './records';

/** An earlier state of a BOQ, kept every time a change to it is saved. */
export interface BoqVersion {
  version: number;
  /** When the next version replaced this one, and who saved that change. */
  replacedAt: string;
  replacedBy?: string;
  status: BoqDocStatus;
  items: BoqItem[];
  costs: { labor: number; programming: number; other: number };
  discount: number;
  serviceMargin: number;
}

export interface BoqDocument {
  code: string;
  version: number;
  title: L;
  clientId: string;
  workflowId: string;
  dealId: string;
  ownerId: string;
  status: BoqDocStatus;
  discount: number;
  serviceMargin: number;
  surveyCode: string;
  surveyBy: string;
  surveyDate: string;
  currency: Currency;
  projectType?: ProjectType;
  vat: number;
  targetMargin: number;
  costs: { labor: number; programming: number; other: number };
  items: BoqItem[];
  /** Earlier versions, newest first. */
  history: BoqVersion[];
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  rejectedBy?: string;
  /** When the BOQ was first sent for Technical approval; later resubmissions keep it. */
  firstSubmittedAt?: string;
  /** Who last sent it for Technical approval: they cannot approve it. */
  submittedBy?: string;
  /** Every return to Pre-Sales, oldest first. Older records only have the latest `rejectionReason`. */
  rejections?: BoqRejection[];
}

/** One Technical rejection of a submitted BOQ version. */
export interface BoqRejection {
  version: number;
  at: string;
  by: string;
  reason: string;
}
