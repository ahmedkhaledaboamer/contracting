import type { L, SystemId } from '../types/domain';
import type {
  FollowUp,
  FollowUpChannel,
  Partner,
  Submittal,
  SubmittalDecision,
  SubmittalKind,
  SurveyAttachment
} from '../types/records';
import { deals } from './deals';
import { clients } from './clients';
import { surveyEngineerFor } from './chain';
import { between, pickBy } from './seed';
import { nextCode } from './settings';
import { daysAgo, daysFromNow } from '../lib/dates';

/* Subcontractors and consultants the company works with (fictional firms), with the trades they cover. */
const partnerSeeds: [string, string, Partner['type'], string, SystemId[]][] = [
  ['Sandhill Building Contracting', 'ساندهيل لمقاولات البناء', 'contractor', 'dubai', ['concrete', 'masonry']],
  ['Northgate Builders', 'نورثجيت للبناء', 'contractor', 'sharjah', ['masonry', 'finishes']],
  ['Capstone Fit-out Contracting', 'كابستون للتشطيبات والمقاولات', 'contractor', 'abuDhabi', ['finishes', 'joinery']],
  ['Ras Peak Contracting', 'راس بيك للمقاولات', 'contractor', 'rasAlKhaimah', ['earthworks', 'roads']],
  ['Meridian MEP Engineering', 'ميريديان للأعمال الكهروميكانيكية', 'contractor', 'dubai', ['electrical', 'hvac']],
  ['Falconline Fire Protection', 'فالكون لاين للحماية من الحريق', 'contractor', 'dubai', ['fireSafety', 'plumbing']],
  ['Creekview Engineering Consultants', 'كريك فيو للاستشارات الهندسية', 'consultant', 'dubai', ['concrete', 'masonry']],
  ['Bayt Al Tasmeem Consultants', 'بيت التصميم للاستشارات الهندسية', 'consultant', 'dubai', ['concrete', 'finishes']],
  ['Orbit Engineering Consultants', 'أوربت للاستشارات الهندسية', 'consultant', 'sharjah', ['electrical', 'hvac']],
  ['Jimi Design Partnership', 'الجيمي للتصميم ومشاركوه', 'consultant', 'alAin', ['finishes', 'external']],
  [
    'Corniche Engineering Consultants',
    'الكورنيش للاستشارات الهندسية',
    'consultant',
    'abuDhabi',
    ['roads', 'earthworks']
  ],
  [
    'Hamdan & Saleh Consulting Engineers',
    'حمدان وصالح للاستشارات الهندسية',
    'consultant',
    'dubai',
    ['plumbing', 'fireSafety']
  ]
];

const partnerContacts: L[] = [
  { en: 'Amr Selim', ar: 'عمرو سليم' },
  { en: 'Sara Galal', ar: 'سارة جلال' },
  { en: 'Hany Lotfy', ar: 'هاني لطفي' },
  { en: 'Noha Ezzat', ar: 'نهى عزت' }
];

export const partners: Partner[] = partnerSeeds.map(([en, ar, type, cityId, specialty], i) => ({
  id: `pt-${i + 1}`,
  code: nextCode(type === 'contractor' ? 'contractor' : 'consultant'),
  name: { en, ar },
  type,
  contact: pickBy(partnerContacts, i * 3),
  phone: `+971 5${[0, 2, 4, 5, 6, 8][i % 6]} ${between(i * 3, 100, 999)} ${between(i * 7, 1000, 9999)}`,
  cityId,
  specialty,
  rating: between(i * 5, 30, 50) / 10,
  activeProjects: between(i * 7, 0, 9),
  status: i === 5 ? 'inactive' : 'active',
  ownerId: 'emp-3'
}));

const subjects: L[] = [
  { en: 'Confirm survey date', ar: 'تأكيد موعد المعاينة' },
  { en: 'Discuss quotation revision', ar: 'مناقشة تعديل عرض السعر' },
  { en: 'Follow up on contract signature', ar: 'متابعة توقيع العقد' },
  { en: 'Send material catalogues and samples', ar: 'إرسال كتالوجات وعينات المواد' },
  { en: 'Introduce the estimation engineer', ar: 'تقديم مهندس الدراسات والتسعير' }
];

const channels: FollowUpChannel[] = ['call', 'visit', 'email'];

const closedOutcomes = [
  'Client confirmed the survey slot for Thursday morning.',
  'Client asked for a second option on the tile brand; revision to follow.',
  'Catalogues sent; client reviewing them with the consultant.'
];

export const followUps: FollowUp[] = deals.slice(0, 32).map((d, i) => {
  const offset = between(i * 7 + 1, -9, 12);
  const done = i % 4 === 0;
  return {
    id: `fu-${i + 1}`,
    code: nextCode('followUp'),
    clientId: d.clientId,
    dealId: d.id,
    ownerId: d.ownerId,
    channel: channels[i % channels.length],
    subject: subjects[i % subjects.length],
    dueDate: offset < 0 ? daysAgo(-offset) : daysFromNow(offset),
    status: done ? 'done' : offset < 0 ? 'overdue' : 'pending',
    // A done follow-up keeps who closed it, when, and what came of it.
    ...(done
      ? {
          closedAt: daysAgo(Math.max(0, -offset) + 1),
          closedBy: d.ownerId,
          outcome: closedOutcomes[i % closedOutcomes.length]
        }
      : {})
  };
});

const submittalTitles: [L, SubmittalKind, SystemId][] = [
  [{ en: 'HVAC load calculation and duct layout', ar: 'حسابات الأحمال وتوزيع مجاري الهواء' }, 'systemDesign', 'hvac'],
  [{ en: 'Ground floor shop drawing', ar: 'المخطط التنفيذي للدور الأرضي' }, 'shopDrawing', 'concrete'],
  [{ en: 'Waterproofing material submittal', ar: 'اعتماد مواد العزل المائي' }, 'submittal', 'waterproofing'],
  [{ en: 'Porcelain tile material specification', ar: 'مواصفات مواد بلاط البورسلان' }, 'materialSpec', 'finishes'],
  [{ en: 'Fire alarm and sprinkler layout', ar: 'مخطط إنذار الحريق والرشاشات' }, 'systemDesign', 'fireSafety'],
  [{ en: 'Typical floor blockwork drawing', ar: 'مخطط البلوك للدور المتكرر' }, 'shopDrawing', 'masonry']
];

const submittalStates: Submittal['status'][] = ['draft', 'submitted', 'approved', 'rejected', 'approved'];

/** The Technical Manager reviews submittals (the same reviewer as the BOQ). */
const SUBMITTAL_REVIEWER = 'emp-11';

const rejectionReasons = [
  'The roof detail misses the parapet upturn; show the waterproofing turned up 300 mm.',
  'Drainage routes clash with the HVAC duct on level 2; reroute through the east shaft.',
  'The datasheet is for a different product; resubmit with the approved brand and model.'
];

export const submittals: Submittal[] = Array.from({ length: 18 }, (_, i) => {
  const [title, kind, system] = submittalTitles[i % submittalTitles.length];
  const client = clients[(i * 3) % clients.length];
  return {
    id: `sb-${i + 1}`,
    code: nextCode('submittal'),
    title,
    kind,
    clientId: client.id,
    ownerId: client.ownerId,
    engineerId: surveyEngineerFor(client.cityId),
    system,
    revision: 1 + (i % 3),
    status: submittalStates[i % 5],
    consultantId: `pt-${7 + (i % 6)}`,
    date: daysAgo(between(i * 5, 1, 45))
  };
}).map(withReviewTrail);

/** A one-page PDF that opens in the browser, standing in for the drawing a demo submittal carries. */
function demoPdf(title: string): string {
  const text = title.replace(/[()\\]/g, '');
  const stream = `BT /F1 18 Tf 60 760 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return `data:application/pdf;base64,${btoa(body)}`;
}

/**
 * A demo submittal that went to review carries the drawing of each revision and the log of every step: submitted,
 * rejected with its reason and reopened for the earlier revisions, then the decision on the current one.
 */
function withReviewTrail(s: Submittal, i: number): Submittal {
  if (s.status === 'draft') return s;
  const files: SurveyAttachment[] = [];
  const decisions: SubmittalDecision[] = [];
  const end = new Date(s.date).getTime();
  const step = (k: number) => new Date(end - (s.revision * 3 - k) * 86_400_000).toISOString();
  for (let rev = 1; rev <= s.revision; rev += 1) {
    const base = (rev - 1) * 3;
    const file: SurveyAttachment = {
      id: `sf-${s.id}-r${rev}`,
      name: `${s.code}-rev${rev}.pdf`,
      type: 'application/pdf',
      size: 180_000 + between(i * 7 + rev, 0, 900_000),
      url: demoPdf(`${s.code} ${s.title.en} - revision ${rev}`),
      uploadedBy: s.engineerId,
      uploadedAt: step(base)
    };
    files.push(file);
    decisions.push({ revision: rev, action: 'submitted', by: s.engineerId, at: step(base + 1), fileIds: [file.id] });
    const last = rev === s.revision;
    if (!last) {
      decisions.push({
        revision: rev,
        action: 'rejected',
        by: SUBMITTAL_REVIEWER,
        at: step(base + 2),
        reason: rejectionReasons[(i + rev) % rejectionReasons.length],
        fileIds: [file.id]
      });
      decisions.push({ revision: rev, action: 'revised', by: s.engineerId, at: step(base + 2.5), fileIds: [] });
    } else if (s.status === 'approved' || s.status === 'rejected') {
      decisions.push({
        revision: rev,
        action: s.status,
        by: SUBMITTAL_REVIEWER,
        at: s.date,
        reason: s.status === 'rejected' ? rejectionReasons[i % rejectionReasons.length] : undefined,
        fileIds: [file.id]
      });
    }
  }
  return { ...s, files, decisions };
}
