import type { L } from '../../types/domain';
import { onApproved, pendingChangeFor, proposeChange, type SensitiveChange } from '../security/sensitiveChanges';

/**
 * The customer portal's Terms of Use and Privacy Policy, and the signature added to system emails (the API's
 * LegalTexts): each in English and Arabic, every change a new version (Settings › Document templates). All are empty
 * until the company pastes its official wording; while one is empty the portal does not show it or ask for consent,
 * and emails go without a signature.
 *
 * The Terms and the Privacy Policy bind customers: a change to either waits for the CEO or GM other than whoever made it
 * (sensitive change `legalText`) and becomes the version the portal shows only once approved. The email signature is
 * published at once.
 *
 * Consent: the signing page asks a customer to accept the versions in force they have not accepted yet, and keeps
 * which version they accepted and when (the API's portal_consents).
 */
export const legalTextKinds = ['portalTerms', 'portalPrivacy', 'emailSignature'] as const;
export type LegalTextKind = (typeof legalTextKinds)[number];

/** The texts a customer accepts on the portal. */
const PORTAL_KINDS = ['portalTerms', 'portalPrivacy'] as const;

export const LEGAL_TEXT_MAX: Record<LegalTextKind, number> = {
  portalTerms: 20_000,
  portalPrivacy: 20_000,
  emailSignature: 1_000
};

export interface LegalText {
  kind: LegalTextKind;
  /** 0: never set. */
  version: number;
  text: L;
  publishedBy?: string;
  /** Who approved it (the portal texts). */
  approvedBy?: string;
  publishedAt?: string;
}

/** A kind as Settings shows it: the version in use and the change waiting for the CEO or GM (portal texts). */
export interface LegalTextEntry extends LegalText {
  pending?: SensitiveChange;
}

export interface LegalTextView extends LegalTextEntry {
  history: LegalText[];
}

/** What the portal shows: each text only once set. */
export interface PortalLegal {
  terms?: { version: number; text: L; publishedAt: string };
  privacy?: { version: number; text: L; publishedAt: string };
}

export interface ConsentNeeded {
  kind: 'portalTerms' | 'portalPrivacy';
  version: number;
}

export interface PortalConsent extends ConsentNeeded {
  clientId: string;
  contractId?: string;
  /** Accepted on the handover certificate page of this project. */
  projectId?: string;
  acceptedAt: string;
  userAgent?: string;
}

/** A consent kept on the record the customer signed (the handover certificate). */
export interface RecordedConsent extends ConsentNeeded {
  acceptedAt: string;
  ip?: string;
  userAgent?: string;
}

const versions: LegalText[] = [];
const consents: PortalConsent[] = [];

const isKind = (kind: string): kind is LegalTextKind => (legalTextKinds as readonly string[]).includes(kind);
export const needsApproval = (kind: LegalTextKind) => (PORTAL_KINDS as readonly string[]).includes(kind);
export const isSet = (text: L) => (text.en + text.ar).trim() !== '';

export function currentLegalText(kind: LegalTextKind): LegalText {
  return versions.find((v) => v.kind === kind) ?? { kind, version: 0, text: { en: '', ar: '' } };
}

function entry(kind: LegalTextKind): LegalTextEntry {
  const pending = needsApproval(kind) ? pendingChangeFor('legalText', kind) : undefined;
  return { ...currentLegalText(kind), ...(pending ? { pending } : {}) };
}

export const listLegalTexts = (): LegalTextView[] =>
  legalTextKinds.map((kind) => ({ ...entry(kind), history: versions.filter((v) => v.kind === kind) }));

const cleanText = (kind: LegalTextKind, text: Partial<L>): L => {
  const max = LEGAL_TEXT_MAX[kind];
  return {
    en: String(text.en ?? '')
      .trim()
      .slice(0, max),
    ar: String(text.ar ?? '')
      .trim()
      .slice(0, max)
  };
};

function insertVersion(
  kind: LegalTextKind,
  text: L,
  by: string | undefined,
  approvedBy: string | undefined,
  now: Date
) {
  const next: LegalText = {
    kind,
    version: currentLegalText(kind).version + 1,
    text,
    ...(by ? { publishedBy: by } : {}),
    ...(approvedBy ? { approvedBy } : {}),
    publishedAt: now.toISOString()
  };
  versions.unshift(next);
  return next;
}

/**
 * A changed text: the email signature becomes the next version at once; the Terms or the Privacy Policy wait for the
 * CEO or GM (`pending`). An identical one is refused. Emptying both languages withdraws it (approved the same way).
 */
export function publishLegalText(kind: string, text: Partial<L>, actorId: string, now = new Date()): LegalTextEntry {
  if (!isKind(kind)) throw new Error('common.notFound');
  const clean = cleanText(kind, text);
  const current = currentLegalText(kind);
  if (clean.en === current.text.en && clean.ar === current.text.ar) throw new Error('settings.legal.err.unchanged');
  if (needsApproval(kind)) {
    proposeChange('legalText', kind, { version: current.version, ...current.text }, { ...clean }, actorId);
    return entry(kind);
  }
  insertVersion(kind, clean, actorId, undefined, now);
  return entry(kind);
}

// An approved change (sensitive changes) becomes the version the portal shows.
onApproved('legalText', (kind, after, actorId) => {
  if (!isKind(kind) || !needsApproval(kind)) return;
  const pending = pendingChangeFor('legalText', kind);
  insertVersion(kind, cleanText(kind, after as Partial<L>), pending?.proposedBy, actorId, new Date());
});

export function portalLegal(): PortalLegal {
  const out: PortalLegal = {};
  const pick = (kind: LegalTextKind) => {
    const c = currentLegalText(kind);
    return isSet(c.text) ? { version: c.version, text: c.text, publishedAt: c.publishedAt ?? '' } : undefined;
  };
  const terms = pick('portalTerms');
  const privacy = pick('portalPrivacy');
  if (terms) out.terms = terms;
  if (privacy) out.privacy = privacy;
  return out;
}

/** The portal texts in force a client has not accepted yet (none while they are empty). */
export function consentNeeded(clientId: string): ConsentNeeded[] {
  return PORTAL_KINDS.flatMap((kind) => {
    const c = currentLegalText(kind);
    const accepted = consents.some((x) => x.clientId === clientId && x.kind === kind && x.version === c.version);
    return isSet(c.text) && !accepted ? [{ kind, version: c.version }] : [];
  });
}

/** Without `accepted` a step needing consent is refused; with it each version is recorded with the time. */
export function requireConsent(
  clientId: string,
  /** The contract being signed, or `{ projectId }` on the handover certificate page. */
  ref: string | { contractId?: string; projectId?: string } | undefined,
  accepted: boolean,
  userAgent?: string,
  now = new Date()
): void {
  const needed = consentNeeded(clientId);
  if (needed.length === 0) return;
  if (!accepted) throw new Error('portal.legal.consentRequired');
  const { contractId, projectId } = typeof ref === 'string' ? { contractId: ref, projectId: undefined } : (ref ?? {});
  needed.forEach((n) =>
    consents.push({
      ...n,
      clientId,
      ...(contractId ? { contractId } : {}),
      ...(projectId ? { projectId } : {}),
      acceptedAt: now.toISOString(),
      ...(userAgent ? { userAgent: userAgent.slice(0, 300) } : {})
    })
  );
}

export const consentsOf = (clientId: string) => consents.filter((c) => c.clientId === clientId);

/**
 * The client's acceptance of each portal text in force (on this step or earlier), kept on the record they signed:
 * the handover certificate (the API's LegalTexts::acceptedInForce). Empty when none is set.
 */
export function acceptedInForce(clientId: string): RecordedConsent[] {
  return PORTAL_KINDS.flatMap((kind) => {
    const c = currentLegalText(kind);
    const row = isSet(c.text)
      ? consents.find((x) => x.clientId === clientId && x.kind === kind && x.version === c.version)
      : undefined;
    return row
      ? [
          {
            kind,
            version: row.version,
            acceptedAt: row.acceptedAt,
            ...(row.userAgent ? { userAgent: row.userAgent } : {})
          }
        ]
      : [];
  });
}

/** The email signature, when one is set. */
export function emailSignature(): L | null {
  const text = currentLegalText('emailSignature').text;
  return isSet(text) ? text : null;
}

/** A plain-text system email with the signature added when set (the API's mail/plain view). */
export function withEmailSignature(body: string): string {
  const signature = emailSignature();
  return signature ? `${body}\n\n-- \n${[signature.en, signature.ar].join('\n').trim()}` : body;
}

export const resetLegalTextsForTests = () => {
  versions.splice(0);
  consents.splice(0);
};
