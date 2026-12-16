/**
 * Quotation conversion (proposal p.8): quotations sent to the customer, accepted or signed, and converted to a
 * project, with the rates per sales engineer and per month, the average days between the steps and why deals were
 * lost. Revisions count once: only the latest version of each quotation code is used.
 */
import type { Deal } from '../../types/domain';
import type { Contract, Quotation } from '../../types/records';

const DAY = 86_400_000;
const days = (from: string, to: string) =>
  Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / DAY));

/** Approved by the GM and released to the customer (or already under contract). */
const SENT: Quotation['status'][] = ['approved', 'submitted', 'expired'];

export interface ConversionStep {
  quotationId: string;
  code: string;
  ownerId: string;
  dealId: string;
  createdAt: string;
  sent: boolean;
  /** Verbal acceptance or a signature. */
  accepted: boolean;
  signed: boolean;
  converted: boolean;
  signedAt?: string;
  /** Project start date of the converted contract. */
  convertedAt?: string;
  lost: boolean;
  lostReason?: string;
}

/** The latest version of each quotation; imported (migrated) quotations are history and convert nothing. */
function latestVersions(quotations: Quotation[]): Quotation[] {
  const byCode = new Map<string, Quotation>();
  quotations
    .filter((q) => !q.migrated)
    .forEach((q) => {
      const current = byCode.get(q.code);
      if (!current || q.version > current.version) byCode.set(q.code, q);
    });
  return [...byCode.values()];
}

export function conversionSteps(
  quotations: Quotation[],
  contracts: Pick<
    Contract,
    'quotationId' | 'quotationCode' | 'status' | 'signedAt' | 'verbalAcceptance' | 'projectCode'
  >[],
  deals: Pick<Deal, 'id' | 'stage' | 'lostReason'>[],
  projectStart: (projectCode: string) => string | undefined = () => undefined
): ConversionStep[] {
  const dealOf = new Map(deals.map((d) => [d.id, d]));
  return latestVersions(quotations).map((q) => {
    const contract = contracts.find((c) => c.quotationId === q.id || c.quotationCode === q.code);
    const signed = contract?.status === 'signed' || contract?.status === 'converted';
    const converted = contract?.status === 'converted';
    const deal = dealOf.get(q.dealId);
    const lost = !signed && (deal?.stage === 'lost' || q.status === 'expired');
    return {
      quotationId: q.id,
      code: q.code,
      ownerId: q.ownerId,
      dealId: q.dealId,
      createdAt: q.createdAt,
      sent: Boolean(contract) || SENT.includes(q.status),
      accepted: signed || Boolean(contract?.verbalAcceptance),
      signed,
      converted,
      signedAt: signed ? contract?.signedAt : undefined,
      convertedAt: converted && contract?.projectCode ? projectStart(contract.projectCode) : undefined,
      lost,
      lostReason: lost ? (deal?.lostReason ?? (q.status === 'expired' ? 'expired' : undefined)) : undefined
    };
  });
}

export interface ConversionSummary {
  key: string;
  quotations: number;
  sent: number;
  accepted: number;
  signed: number;
  converted: number;
  lost: number;
  /** Signed / sent, in percent. */
  signRate: number;
  /** Converted / sent, in percent. */
  conversionRate: number;
  /** Average days from the quotation to the signature, over signed quotations with a date. */
  avgDaysToSign: number | null;
  /** Average days from the signature to the project start, over converted quotations with both dates. */
  avgDaysToProject: number | null;
}

const average = (values: number[]) =>
  values.length ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : null;
const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

export function summarize(key: string, steps: ConversionStep[]): ConversionSummary {
  const sent = steps.filter((s) => s.sent);
  const signed = steps.filter((s) => s.signed);
  const converted = steps.filter((s) => s.converted);
  return {
    key,
    quotations: steps.length,
    sent: sent.length,
    accepted: steps.filter((s) => s.accepted).length,
    signed: signed.length,
    converted: converted.length,
    lost: steps.filter((s) => s.lost).length,
    signRate: pct(signed.length, sent.length),
    conversionRate: pct(converted.length, sent.length),
    avgDaysToSign: average(signed.flatMap((s) => (s.signedAt ? [days(s.createdAt, s.signedAt)] : []))),
    avgDaysToProject: average(
      converted.flatMap((s) => (s.signedAt && s.convertedAt ? [days(s.signedAt, s.convertedAt)] : []))
    )
  };
}

/** One summary per key (sales engineer, or the quotation month `YYYY-MM`). */
export function conversionBy(steps: ConversionStep[], keyOf: (s: ConversionStep) => string): ConversionSummary[] {
  const groups = new Map<string, ConversionStep[]>();
  steps.forEach((s) => groups.set(keyOf(s), [...(groups.get(keyOf(s)) ?? []), s]));
  return [...groups.entries()].map(([key, own]) => summarize(key, own));
}

/** Lost quotations by reason (the deal's lost reason, or `expired`). */
export function lostReasonCounts(steps: ConversionStep[]): Record<string, number> {
  return steps.reduce<Record<string, number>>((acc, s) => {
    if (s.lost) acc[s.lostReason ?? 'unknown'] = (acc[s.lostReason ?? 'unknown'] ?? 0) + 1;
    return acc;
  }, {});
}
