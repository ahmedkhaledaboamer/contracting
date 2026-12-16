import type { AppNotification, L } from '../../types/domain';
import type { DocumentKind, EmployeeDocument } from '../../types/backoffice';
import { documentExpiryAlerts } from './complianceEngine';

const documentName: Record<DocumentKind, L> = {
  residency: { en: 'Residence visa', ar: 'تأشيرة الإقامة' },
  nationalId: { en: 'Emirates ID', ar: 'الهوية الإماراتية' },
  passport: { en: 'Passport', ar: 'جواز السفر' },
  labourCard: { en: 'Labour card', ar: 'بطاقة العمل' },
  contract: { en: 'Employment contract', ar: 'عقد العمل' },
  offerLetter: { en: 'Employment offer letter', ar: 'عرض العمل' }
};

/** A notification to send, keyed once per document, expiry date and alert stage. */
export type DocumentAlert = Omit<AppNotification, 'id' | 'read' | 'recipientId'> & { key: string };

/** The document's details on Employee Documents (number, expiry, scan and the renew action). */
export const employeeDocumentLink = (documentId: string) => `/hr/documents?open=${encodeURIComponent(documentId)}`;

/**
 * Expiry notifications for employee documents at the tightest stage reached (by default <=30, <=15, <=7 days, then
 * expired). The key
 * holds the stage and the expiry date, so each stage is sent once and a renewed document starts again.
 */
export function employeeDocumentAlerts(
  documents: EmployeeDocument[],
  now: Date,
  nameOf: (employeeId: string) => L | undefined,
  /** Days before expiry that alert (Settings › Automation); 30, 15 and 7 by default. */
  stages?: readonly number[]
): DocumentAlert[] {
  const byId = new Map(documents.map((document) => [document.id, document]));
  return documentExpiryAlerts(documents, now, stages).map(({ documentId, employeeId, days, remaining }) => {
    const document = byId.get(documentId) as EmployeeDocument;
    const kind = documentName[document.kind];
    const person = nameOf(employeeId) ?? { en: employeeId, ar: employeeId };
    const date = (document.expiry as string).slice(0, 10);
    const expired = days === 0;
    return {
      key: `document-${documentId}-${date}-${days}`,
      type: expired ? 'overdue' : 'sla',
      dept: 'hr',
      title: expired
        ? { en: `${kind.en} expired: ${person.en}`, ar: `انتهت صلاحية ${kind.ar}: ${person.ar}` }
        : {
            en: `${kind.en} expires in ${remaining} days: ${person.en}`,
            ar: `تنتهي صلاحية ${kind.ar} خلال ${remaining} يومًا: ${person.ar}`
          },
      body: {
        en: `${document.number} · expiry ${date}${expired ? ' · renew now' : ''}`,
        ar: `${document.number} · تاريخ الانتهاء ${date}${expired ? ' · يلزم التجديد الآن' : ''}`
      },
      time: now.toISOString(),
      link: employeeDocumentLink(documentId)
    };
  });
}
