import type { MockImplementation } from '../lib/api/contract';
import type { insightsContract } from '../features/insights/repository';
import { accountingSettings } from '../data/accounting';
import {
  activeSessions,
  backups,
  companyProfile,
  securitySettings,
  type ActiveSession,
  type BackupEntry
} from '../data/systemSettings';
import { auditSensitive } from '../features/security/audit';
import { companyProfileErrors, companyProfileSchema, securitySettingsSchema } from '../features/settings/rules';
import { MockHttpError } from './createHandlers';
import { onApproved, pendingChangeFor, proposeChange } from '../features/security/sensitiveChanges';
import {
  documentAssets,
  listDocumentTemplates,
  previewDocument,
  proposeDocumentTemplate,
  setDocumentAsset,
  templateForPreview
} from '../features/settings/documentTemplates';
import { listLegalTexts, publishLegalText } from '../features/settings/legalTexts';

type SettingsEndpoints =
  | 'companyProfile'
  | 'setCompanyProfile'
  | 'securitySettings'
  | 'setSecuritySettings'
  | 'listSessions'
  | 'signOutOtherSessions'
  | 'endSession'
  | 'listBackups'
  | 'runBackup'
  | 'documentTemplates'
  | 'proposeDocumentTemplate'
  | 'previewDocumentTemplate'
  | 'documentAssets'
  | 'setDocumentAsset'
  | 'legalTexts'
  | 'setLegalText';

/** The TRN lives in the accounting settings too (the VAT page edits it), so the profile reads it from there. */
const currentProfile = () => ({
  ...companyProfile,
  trn: accountingSettings.trn,
  pendingIdentity: pendingChangeFor('companyIdentity', 'company')
});

/** S-5: the fields that identify the company; a change to one already on file waits for the CEO or GM. */
const identityOf = (p: { legalName: { en: string; ar: string }; iban: string; trn: string }) => ({
  legalNameEn: p.legalName.en,
  legalNameAr: p.legalName.ar,
  iban: p.iban,
  trn: p.trn
});
onApproved('companyIdentity', (_target, after, actorId) => {
  companyProfile.legalName = { en: String(after.legalNameEn), ar: String(after.legalNameAr) };
  companyProfile.iban = String(after.iban);
  accountingSettings.trn = String(after.trn);
  Object.assign(companyProfile, { updatedAt: new Date().toISOString(), updatedBy: actorId });
});

/** The caller's own session, as the backend would list it beside the others. */
const currentSession = (actorId: string): ActiveSession => ({
  id: `current-${actorId}`,
  userId: actorId,
  device: typeof navigator === 'undefined' ? 'Browser' : browserName(navigator.userAgent),
  ip: '94.200.18.10',
  location: { en: 'Dubai', ar: 'دبي' },
  startedAt: new Date(Date.now() - 15 * 60_000).toISOString(),
  lastActiveAt: new Date().toISOString(),
  current: true
});

function browserName(agent: string) {
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /Chrome\//.test(agent)
      ? 'Chrome'
      : /Firefox\//.test(agent)
        ? 'Firefox'
        : 'Safari';
  const os = /Windows/.test(agent)
    ? 'Windows'
    : /Mac OS/.test(agent)
      ? 'macOS'
      : /Android/.test(agent)
        ? 'Android'
        : 'Linux';
  return `${browser} · ${os}`;
}

export const settingsMock: Pick<MockImplementation<typeof insightsContract>, SettingsEndpoints> = {
  companyProfile: () => currentProfile(),
  setCompanyProfile: (input, { actorId }) => {
    const errors = companyProfileErrors(input);
    const first = Object.values(errors)[0];
    if (first) throw new MockHttpError(422, first, errors);
    const saved = companyProfileSchema.parse(input);
    const before = identityOf({ ...companyProfile, trn: accountingSettings.trn });
    const after = identityOf(saved);
    const moved = (Object.keys(before) as (keyof typeof before)[]).some(
      (k) => before[k] !== '' && before[k] !== after[k]
    );
    if (moved) {
      try {
        proposeChange('companyIdentity', 'company', before, after, actorId);
      } catch (error) {
        throw new MockHttpError(409, error instanceof Error ? error.message : 'common.errorTitle');
      }
      Object.assign(companyProfile, saved, {
        legalName: companyProfile.legalName,
        iban: companyProfile.iban,
        updatedAt: new Date().toISOString(),
        updatedBy: actorId
      });
    } else {
      Object.assign(companyProfile, saved, { updatedAt: new Date().toISOString(), updatedBy: actorId });
      if (saved.trn !== accountingSettings.trn) accountingSettings.trn = saved.trn;
    }
    auditSensitive(actorId, 'security', 'updated the company profile', saved.legalName.en);
    return currentProfile();
  },
  documentTemplates: () => listDocumentTemplates(),
  proposeDocumentTemplate: ({ kind, ...content }, { actorId }) => {
    try {
      return proposeDocumentTemplate(kind, content, actorId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'common.errorTitle';
      throw new MockHttpError(
        message === 'common.notFound' ? 404 : message === 'security.changes.err.pending' ? 409 : 422,
        message
      );
    }
  },
  /** INT-03: without a server PDF, the preview is the layout itself as a JSON data URL; nothing is kept. */
  previewDocumentTemplate: ({ kind, ...input }) => {
    try {
      const template = templateForPreview(kind, input);
      const layout = previewDocument(template.kind, template, currentProfile());
      return {
        name: `preview-${template.kind}.pdf`,
        templateVersion: template.version,
        dataUrl: `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ watermark: 'PREVIEW / معاينة', ...layout }))}`
      };
    } catch (error) {
      throw new MockHttpError(404, error instanceof Error ? error.message : 'common.notFound');
    }
  },
  documentAssets: () => documentAssets(),
  legalTexts: () => listLegalTexts(),
  setLegalText: ({ kind, text }, { actorId }) => {
    try {
      const saved = publishLegalText(kind, text, actorId);
      // The portal texts wait for the CEO or GM (the proposal is audited as a sensitive change).
      if (!saved.pending) auditSensitive(actorId, 'security', `published the ${kind} text v${saved.version}`, kind);
      return saved;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'common.errorTitle';
      const status = message === 'common.notFound' ? 404 : message === 'security.changes.err.pending' ? 409 : 422;
      throw new MockHttpError(status, message);
    }
  },
  setDocumentAsset: ({ slot, file }, { actorId }) => {
    try {
      const saved = setDocumentAsset(slot, file, actorId);
      auditSensitive(
        actorId,
        'security',
        file ? `uploaded a new document ${slot}` : `removed the document ${slot}`,
        slot
      );
      return saved;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'common.errorTitle';
      if (message === 'common.notFound') throw new MockHttpError(404, message);
      throw new MockHttpError(422, message, { file: message });
    }
  },
  securitySettings: () => securitySettings,
  setSecuritySettings: (input, { actorId }) => {
    const parsed = securitySettingsSchema.safeParse({ ...securitySettings, ...input });
    if (!parsed.success) throw new MockHttpError(422, parsed.error.issues[0]?.message ?? 'validation.invalid');
    Object.assign(securitySettings, parsed.data);
    auditSensitive(actorId, 'security', 'changed the security settings', Object.keys(input).join(', '));
    return securitySettings;
  },
  listSessions: (_, { actorId }) => [currentSession(actorId), ...activeSessions],
  signOutOtherSessions: (_, { actorId }) => {
    const before = activeSessions.length;
    for (let i = activeSessions.length - 1; i >= 0; i--) {
      if (activeSessions[i].userId === actorId) activeSessions.splice(i, 1);
    }
    const ended = before - activeSessions.length;
    auditSensitive(actorId, 'security', `signed out ${ended} other session(s)`, actorId);
    return { ended };
  },
  endSession: ({ id }, { actorId }) => {
    if (id.startsWith('current-')) throw new MockHttpError(409, 'settings.security.sessions.currentBlocked');
    const index = activeSessions.findIndex((s) => s.id === id);
    if (index < 0) throw new MockHttpError(404, 'Session not found');
    const [ended] = activeSessions.splice(index, 1);
    auditSensitive(actorId, 'security', `ended a session (${ended.device})`, ended.userId);
    return null;
  },
  listBackups: () => [...backups].sort((a, b) => b.at.localeCompare(a.at)),
  runBackup: (_, { actorId }) => {
    const last = backups[backups.length - 1];
    const entry: BackupEntry = {
      id: `bk-${backups.length + 1}-${Date.now()}`,
      at: new Date().toISOString(),
      kind: 'manual',
      by: actorId,
      sizeMb: (last?.sizeMb ?? 410) + 1,
      encrypted: true,
      files: 0,
      offsite: 'notConfigured'
    };
    backups.push(entry);
    auditSensitive(actorId, 'security', 'started a backup', entry.id);
    return entry;
  }
};
