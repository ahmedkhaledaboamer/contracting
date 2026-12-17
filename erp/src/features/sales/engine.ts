import type { FollowUp, FollowUpChannel, Partner } from '../../types/records';
import type { SystemId } from '../../types/domain';
import { cityById } from '../../config/cities';
import { systems } from '../../config/systems';
import { followUps, partners } from '../../data/salesRecords';
import { must } from '../engineUtils';
import { channels } from './followUpChannels';

/* Record edits for Sales: follow-ups and contractors / consultants. The chain steps live in handoff/engine.ts. */

const PHONE = /^\+?[0-9\s]{8,16}$/;
const validDate = (value: string) => Boolean(value) && !Number.isNaN(new Date(value).getTime());

export interface FollowUpChanges {
  channel: FollowUpChannel;
  dueDate: string;
  subject: string;
}

/** Changes an open follow-up: channel, due date (a reschedule) and subject. A closed one stays as it was. */
export function updateFollowUp(id: string, input: FollowUpChanges): FollowUp {
  const row = must(
    followUps.find((x) => x.id === id),
    'Follow-up'
  );
  if (row.status === 'done') throw new Error('crmForms.blocked.followUpClosed');
  if (!channels.includes(input.channel)) throw new Error('crmForms.blocked.channel');
  if (!validDate(input.dueDate)) throw new Error('crmForms.blocked.date');
  const subject = input.subject?.trim();
  if (!subject) throw new Error('crmForms.blocked.subject');
  row.channel = input.channel;
  row.dueDate = new Date(input.dueDate).toISOString();
  if (subject !== row.subject.en && subject !== row.subject.ar) row.subject = { en: subject, ar: subject };
  // A new date in the future lifts the overdue flag; the list shows it as pending again.
  if (row.status === 'overdue' && new Date(row.dueDate).getTime() >= Date.now()) row.status = 'pending';
  return row;
}

/** Closes a follow-up with what came of it. The outcome is required, so the client history says what happened. */
export function closeFollowUp(id: string, outcome: string, note?: string, actorId?: string): FollowUp {
  return closeFollowUps([id], outcome, note, actorId)[0];
}

/**
 * Closes several open follow-ups with one outcome (and an optional note), as when a bulk "mark done" is confirmed.
 * Nothing changes unless every follow-up is still open.
 */
export function closeFollowUps(ids: string[], outcome: string, note?: string, actorId?: string): FollowUp[] {
  const rows = [...new Set(ids)].map((id) =>
    must(
      followUps.find((x) => x.id === id),
      'Follow-up'
    )
  );
  if (rows.length === 0) throw new Error('crmForms.blocked.followUpClosed');
  if (rows.some((row) => row.status === 'done')) throw new Error('crmForms.blocked.followUpClosed');
  if (!outcome?.trim() || outcome.trim().length < 3) throw new Error('crmForms.blocked.outcome');
  const closedAt = new Date().toISOString();
  rows.forEach((row) => {
    row.status = 'done';
    row.outcome = outcome.trim();
    row.outcomeNote = note?.trim() || undefined;
    row.closedAt = closedAt;
    row.closedBy = actorId ?? row.ownerId;
  });
  return rows;
}

export interface PartnerChanges {
  name: string;
  type: Partner['type'];
  cityId: string;
  contact: string;
  phone: string;
  /** Systems the contractor or consultant works on; at least one. */
  specialty: SystemId[];
}

/** At least one known system, each once, in the catalogue order. */
export function validSpecialty(specialty: unknown): SystemId[] {
  const picked = Array.isArray(specialty) ? specialty : [];
  const list = systems.map((s) => s.id).filter((id) => picked.includes(id));
  if (list.length === 0 || list.length !== new Set(picked).size) throw new Error('crmForms.blocked.specialty');
  return list;
}

/** Corrects a contractor's or consultant's details. Rating and active projects come from the projects. */
export function updatePartner(id: string, input: PartnerChanges): Partner {
  const row = must(
    partners.find((x) => x.id === id),
    'Partner'
  );
  const name = input.name?.trim();
  const contact = input.contact?.trim();
  if (!name || !contact) throw new Error('crmForms.blocked.name');
  if (input.type !== 'contractor' && input.type !== 'consultant') throw new Error('crmForms.blocked.type');
  if (!cityById[input.cityId]) throw new Error('crmForms.blocked.city');
  if (!PHONE.test(input.phone?.trim() ?? '')) throw new Error('crmForms.blocked.phone');
  if (name !== row.name.en && name !== row.name.ar) row.name = { en: name, ar: name };
  if (contact !== row.contact.en && contact !== row.contact.ar) row.contact = { en: contact, ar: contact };
  row.type = input.type;
  row.cityId = input.cityId;
  row.specialty = validSpecialty(input.specialty);
  row.phone = input.phone.trim();
  return row;
}
