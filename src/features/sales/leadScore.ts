import type { LeadScoringSettings } from '../../config/settingsDefaults';
import type { FollowUp, Lead, LeadGrade } from '../../types/records';

/** MKT-01: the rules behind a lead's score and grade. The backend's Sales/Services/LeadScore.php. */

/** When Sales first spoke to the customer: the first follow-up closed on the lead's deal. */
export function firstContact(lead: Pick<Lead, 'dealId'>, followUps: FollowUp[]): string | undefined {
  return followUps
    .filter((x) => x.dealId === lead.dealId && (x.kind ?? 'followUp') === 'followUp' && x.status === 'done')
    .map((x) => x.closedAt)
    .filter((x): x is string => Boolean(x))
    .sort()[0];
}

export function leadScore(lead: Lead, contactedAt: string | undefined, s: LeadScoringSettings): number {
  const w = s.weights;
  const points =
    Math.min(1, lead.value / Math.max(1, s.highValue)) * w.value +
    Math.min(1, lead.systems.length / 3) * w.systems +
    (lead.clientType === 'company' ? w.company : 0) +
    ((lead.phone ? 0.5 : 0) + (lead.email ? 0.5 : 0)) * w.contact +
    (lead.nextFollowUp && new Date(lead.nextFollowUp).getTime() > Date.now() ? w.followUp : 0) +
    (contactedAt ? w.contacted : 0) +
    (lead.status === 'converted' ? w.survey : 0);
  return Math.round(points);
}

/** The grade the score gives, unless the lead is closed or a person set it. */
export function leadGrade(lead: Pick<Lead, 'status' | 'grade'>, score: number, s: LeadScoringSettings): LeadGrade {
  if (lead.status === 'disqualified') return lead.grade === 'invalid' ? 'invalid' : 'unqualified';
  if (lead.grade === 'hot' || lead.grade === 'warm' || lead.grade === 'cold') return lead.grade;
  return score >= s.hot ? 'hot' : score >= s.warm ? 'warm' : 'cold';
}

/** The lead as the API returns it, scored and graded. */
export function scoredLead(lead: Lead, followUps: FollowUp[], s: LeadScoringSettings): Lead {
  const contactedAt = firstContact(lead, followUps);
  const score = leadScore(lead, contactedAt, s);
  return { ...lead, score, grade: leadGrade(lead, score, s), contactedAt };
}

/** Hours from entry to the first contact (or until now), and whether that is later than it should be. */
export function leadResponse(lead: Lead, s: LeadScoringSettings): { hours: number; late: boolean } {
  const end = lead.contactedAt ? new Date(lead.contactedAt).getTime() : Date.now();
  const hours = Math.max(0, (end - new Date(lead.createdAt).getTime()) / 3_600_000);
  return { hours, late: hours > s.responseHours };
}
