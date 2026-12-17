import type { L } from '../../types/domain';
import type { UploadedFile } from '../../utils/readUpload';
import { onApproved, pendingChangeFor, proposeChange, type SensitiveChange } from '../security/sensitiveChanges';
import { invoiceVerifyPath } from '../portal/verifyToken';

/**
 * INT-03: the template of each official PDF, as the API keeps it (DocumentTemplates): a header and a footer line,
 * a terms block (each in English and Arabic) and which optional parts show. A change waits for the CEO or GM
 * (sensitive change `documentTemplate`) and becomes the next version once approved. A document keeps the template
 * version it was issued with (`freezeDocument`) and is never made again with a newer one. The legal parts (seller,
 * TRN, number, date, customer, totals, VAT) are not optional: they cannot be hidden.
 *
 * The company stamp and the authorised signature are images uploaded once (`setDocumentAsset`). A proposed version
 * takes the images on file at that moment and keeps them, so a document shows the stamp of the version it was issued
 * with; a new image shows only once a version with it is approved. Each template may hide them; a tax invoice may also
 * hide its QR code (seller, TRN, time of issue, total, VAT and a link to check the number).
 */
export const documentKinds = [
  'quotation',
  'invoice',
  'proforma',
  'contract',
  'purchaseOrder',
  'voucher',
  'creditNote',
  'payslip',
  'rfq',
  'amcContract',
  'warranty',
  'salaryCertificate',
  'experienceLetter',
  'noc',
  'warningLetter',
  'eosSettlement',
  'leaveForm',
  'clearanceForm'
] as const;
export type DocumentKind = (typeof documentKinds)[number];

/** The parts each kind may hide. */
export const OPTIONAL_PARTS = {
  quotation: ['qty', 'unitPrice', 'validUntil', 'paymentSchedule', 'bank', 'stamp', 'signature'],
  invoice: ['bank', 'notes', 'stamp', 'signature', 'qr'],
  proforma: ['bank', 'notes', 'stamp', 'signature'],
  contract: ['quotationRef', 'stamp', 'signature'],
  // FIN-05, HR-11: the terms block is the PO terms, the voucher or credit-note notes and the payslip note.
  purchaseOrder: ['stamp', 'signature'],
  voucher: ['stamp', 'signature'],
  creditNote: ['stamp', 'signature'],
  payslip: ['stamp', 'signature'],
  // The documents given a place later: the terms block is their official wording, empty until the company sets it
  // (the RFQ terms, the AMC contract terms, the warranty exclusions, the body of each HR letter).
  rfq: ['stamp', 'signature'],
  amcContract: ['stamp', 'signature'],
  warranty: ['stamp', 'signature'],
  salaryCertificate: ['stamp', 'signature'],
  experienceLetter: ['stamp', 'signature'],
  noc: ['stamp', 'signature'],
  warningLetter: ['stamp', 'signature'],
  eosSettlement: ['stamp', 'signature'],
  leaveForm: ['stamp', 'signature'],
  clearanceForm: ['stamp', 'signature']
} as const satisfies Record<DocumentKind, readonly string[]>;
/** The HR letters issued from an employee's record (features/hr/hrLetters.ts); each has its own official text. */
export const HR_LETTER_KINDS = [
  'salaryCertificate',
  'experienceLetter',
  'noc',
  'warningLetter',
  'eosSettlement',
  'leaveForm',
  'clearanceForm'
] as const satisfies readonly DocumentKind[];
export type HrLetterKind = (typeof HR_LETTER_KINDS)[number];

/** The titles the API prints (OfficialDocuments::LETTER_TITLES and sample()). */
export const PLACED_TITLES: Record<'rfq' | 'amcContract' | 'warranty' | HrLetterKind, L> = {
  rfq: { en: 'Request for quotation RFQ-001', ar: 'طلب عرض سعر RFQ-001' },
  amcContract: { en: 'Annual maintenance contract AMC-001', ar: 'عقد صيانة سنوي AMC-001' },
  warranty: { en: 'Warranty certificate', ar: 'شهادة الضمان' },
  salaryCertificate: { en: 'Salary certificate', ar: 'شهادة راتب' },
  experienceLetter: { en: 'Experience certificate', ar: 'شهادة خبرة' },
  noc: { en: 'No objection certificate', ar: 'شهادة عدم ممانعة' },
  warningLetter: { en: 'Warning letter', ar: 'خطاب إنذار' },
  eosSettlement: { en: 'End-of-service settlement', ar: 'مخالصة نهاية الخدمة' },
  leaveForm: { en: 'Leave request form', ar: 'نموذج طلب إجازة' },
  clearanceForm: { en: 'Clearance form', ar: 'نموذج إخلاء طرف' }
};

export type OptionalPart = (typeof OPTIONAL_PARTS)[DocumentKind][number];

export interface TemplateContent {
  header: L;
  footer: L;
  terms: L;
  show: Partial<Record<OptionalPart, boolean>>;
  /** The stamp and signature images of the version (set from the images on file when proposed, never sent). */
  stamp?: string | null;
  signature?: string | null;
}

/** INT-03: the images a template may print. */
export const documentAssetSlots = ['stamp', 'signature'] as const;
export type DocumentAssetSlot = (typeof documentAssetSlots)[number];

export interface DocumentAsset extends Omit<UploadedFile, 'dataUrl'> {
  url: string;
  uploadedBy: string;
  uploadedAt: string;
}

export type DocumentAssets = Record<DocumentAssetSlot, DocumentAsset | null>;

/** PNG or JPG, as the API's settings.document_image_max_bytes. */
export const MAX_DOCUMENT_IMAGE_BYTES = 300 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg'];

const assets: DocumentAssets = { stamp: null, signature: null };

export const documentAssets = (): DocumentAssets => ({ ...assets });

/** Uploads (or, with null, removes) the stamp or the signature. Nothing printed changes until a version takes it. */
export function setDocumentAsset(slot: string, file: UploadedFile | null, actorId: string): DocumentAssets {
  if (!(documentAssetSlots as readonly string[]).includes(slot)) throw new Error('common.notFound');
  const key = slot as DocumentAssetSlot;
  if (file === null) {
    assets[key] = null;
    return documentAssets();
  }
  if (!file.name.trim() || !IMAGE_TYPES.includes(file.type) || !/^data:image\/(png|jpeg);base64,/.test(file.dataUrl))
    throw new Error('settings.docTemplates.err.imageType');
  if (file.size > MAX_DOCUMENT_IMAGE_BYTES) throw new Error('settings.docTemplates.err.imageSize');
  assets[key] = {
    name: file.name.trim().slice(0, 120),
    type: file.type,
    size: file.size,
    // Without a backend the image itself is the link.
    url: file.dataUrl,
    uploadedBy: actorId,
    uploadedAt: new Date().toISOString()
  };
  return documentAssets();
}

/** The images on file now, as a proposed version keeps them. */
const imagesNow = () => ({ stamp: assets.stamp?.url ?? null, signature: assets.signature?.url ?? null });

export interface DocumentTemplate extends TemplateContent {
  kind: DocumentKind;
  /** 0: the built-in template, before any change was approved. */
  version: number;
}

export interface DocumentTemplateView extends DocumentTemplate {
  optional: readonly OptionalPart[];
  pending?: SensitiveChange;
  history: (DocumentTemplate & { proposedBy?: string; approvedBy: string; approvedAt: string })[];
}

const LIMITS = { header: 200, footer: 300, terms: 4000 } as const;

const versions: DocumentTemplateView['history'] = [];

const isKind = (kind: string): kind is DocumentKind => (documentKinds as readonly string[]).includes(kind);

export const blankTemplate = (kind: DocumentKind): TemplateContent => ({
  header: { en: '', ar: '' },
  footer: { en: '', ar: '' },
  terms: { en: '', ar: '' },
  show: Object.fromEntries(OPTIONAL_PARTS[kind].map((p) => [p, true])),
  stamp: null,
  signature: null
});

/**
 * The same shape and order whatever was sent: trimmed, cut to length, every optional part on unless turned off. The
 * images are kept only when they are ours (`images`), never as a caller sent them.
 */
function clean(kind: DocumentKind, input: Partial<TemplateContent>, images = false): TemplateContent {
  const text = (part: keyof typeof LIMITS) => ({
    en: (input[part]?.en ?? '').trim().slice(0, LIMITS[part]),
    ar: (input[part]?.ar ?? '').trim().slice(0, LIMITS[part])
  });
  return {
    header: text('header'),
    footer: text('footer'),
    terms: text('terms'),
    show: Object.fromEntries(OPTIONAL_PARTS[kind].map((p) => [p, input.show?.[p] ?? true])),
    stamp: images ? (input.stamp ?? null) : null,
    signature: images ? (input.signature ?? null) : null
  };
}

export function currentTemplate(kind: DocumentKind): DocumentTemplate {
  const latest = versions.find((v) => v.kind === kind);
  return latest
    ? { kind, version: latest.version, ...clean(kind, latest, true) }
    : { kind, version: 0, ...blankTemplate(kind) };
}

export const listDocumentTemplates = (): DocumentTemplateView[] =>
  documentKinds.map((kind) => {
    const pending = pendingChangeFor('documentTemplate', kind);
    return {
      ...currentTemplate(kind),
      optional: OPTIONAL_PARTS[kind],
      ...(pending ? { pending } : {}),
      history: versions.filter((v) => v.kind === kind)
    };
  });

/** A change waits for a second person; an identical one is refused. */
export function proposeDocumentTemplate(kind: string, input: Partial<TemplateContent>, actorId: string) {
  if (!isKind(kind)) throw new Error('common.notFound');
  const current = currentTemplate(kind);
  const after = clean(kind, { ...input, ...imagesNow() }, true);
  const before = clean(kind, current, true);
  if (JSON.stringify(before) === JSON.stringify(after)) throw new Error('settings.docTemplates.err.unchanged');
  return proposeChange(
    'documentTemplate',
    kind,
    { ...before, version: current.version } as unknown as Record<string, unknown>,
    after as unknown as Record<string, unknown>,
    actorId
  );
}

/** An approved change becomes the next version. */
onApproved('documentTemplate', (kind, after, actorId) => {
  if (!isKind(kind)) return;
  const pending = pendingChangeFor('documentTemplate', kind);
  versions.unshift({
    kind,
    version: currentTemplate(kind).version + 1,
    ...clean(kind, after as Partial<TemplateContent>, true),
    ...(pending ? { proposedBy: pending.proposedBy } : {}),
    approvedBy: actorId,
    approvedAt: new Date().toISOString()
  });
});

/** Issued documents: kept once per document version with the template as it was then (the API's issued_documents). */
const issued = new Map<string, DocumentTemplate>();

export function freezeDocument(kind: DocumentKind, subjectId: string, version = 1): DocumentTemplate {
  const key = `${kind}:${subjectId}:${version}`;
  const found = issued.get(key);
  if (found) return found;
  const kept = currentTemplate(kind);
  issued.set(key, kept);
  return kept;
}

export const resetDocumentTemplatesForTests = () => {
  versions.splice(0);
  issued.clear();
  assets.stamp = null;
  assets.signature = null;
};

/**
 * The template a preview shows: the version waiting for approval (`pending`), else the draft sent, with the images on
 * file now. Nothing is kept (the API's previewDocumentTemplate).
 */
export function templateForPreview(
  kind: string,
  input: Partial<TemplateContent> & { pending?: boolean }
): DocumentTemplate {
  if (!isKind(kind)) throw new Error('common.notFound');
  const version = currentTemplate(kind).version + 1;
  if (input.pending) {
    const pending = pendingChangeFor('documentTemplate', kind);
    if (!pending) throw new Error('common.notFound');
    return { kind, version, ...clean(kind, pending.after as Partial<TemplateContent>, true) };
  }
  return { kind, version, ...clean(kind, { ...input, ...imagesNow() }, true) };
}

/** The text of a tax invoice's QR code, as the API's IssuedDocuments::qrText; its link carries the verify token. */
export function qrText(
  company: { legalName: L; trn: string },
  code: string,
  at: string,
  total: number,
  vat: number,
  origin = typeof window === 'undefined' ? '' : window.location.origin
): string {
  return [
    `Seller: ${company.legalName.en}`,
    `TRN: ${company.trn}`,
    `Invoice: ${code}`,
    `Issued: ${at}`,
    `Total (AED): ${total.toFixed(2)}`,
    `VAT (AED): ${vat.toFixed(2)}`,
    `Verify: ${origin}${invoiceVerifyPath(code)}`
  ].join('\n');
}

/* ---------- Preview ---------- */

export interface PreviewColumn extends L {
  width: number;
  number?: boolean;
}

export interface DocumentPreview {
  title: L;
  facts: { label: L; value: string }[];
  columns: PreviewColumn[];
  rows: (string | L)[][];
  totals: { label: L; value: string }[];
  notes: L[];
  header: L;
  footer: L;
  /** The images printed at the end, when the template shows them. */
  stamp: string | null;
  signature: string | null;
  /** A tax invoice's QR code text. */
  qr: string | null;
}

/** Used when the catalogue cannot be read. */
const SAMPLE_LINES = [
  { name: { en: 'Aluminium sliding window', ar: 'نافذة ألمنيوم منزلقة' }, unitCost: 2850 },
  { name: { en: 'Solid-core timber door', ar: 'باب خشب مصمت' }, unitCost: 1050 },
  { name: { en: 'Wall-hung WC set', ar: 'طقم مرحاض معلّق' }, unitCost: 640 }
];

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * What the PDF of a kind looks like with a template: sample lines from the catalogue, laid out as the server lays
 * out the real document (hidden columns give their room to the description; the amount and totals always show).
 */
export function previewDocument(
  kind: DocumentKind,
  template: TemplateContent,
  company: { iban: string; bankName: string; swift: string; legalName?: L; trn?: string },
  sample: { name: L; unitCost: number }[] = SAMPLE_LINES
): DocumentPreview {
  const show = (part: OptionalPart) => template.show[part] ?? true;
  const marks = {
    stamp: show('stamp') ? (template.stamp ?? null) : null,
    signature: show('signature') ? (template.signature ?? null) : null
  };
  const lines = (sample.length ? sample : SAMPLE_LINES)
    .slice(0, 3)
    .map((p, i) => ({ name: p.name, qty: i + 1, unit: p.unitCost }));
  const net = lines.reduce((s, l) => s + l.qty * l.unit, 0);
  const vat = net * 0.05;
  const terms = template.terms.en || template.terms.ar ? [template.terms] : [];
  const bank =
    company.iban && (kind !== 'contract' ? show('bank') : false)
      ? [
          {
            en: `${company.bankName} · IBAN ${company.iban} · SWIFT ${company.swift}`,
            ar: `${company.bankName} · IBAN ${company.iban} · SWIFT ${company.swift}`
          }
        ]
      : [];
  const date = '2026-12-12';
  if (kind in PLACED_TITLES)
    return {
      title: PLACED_TITLES[kind as keyof typeof PLACED_TITLES],
      facts: [
        { label: { en: 'No.', ar: 'رقم' }, value: 'PREVIEW' },
        { label: { en: 'Date', ar: 'التاريخ' }, value: date }
      ],
      columns: [],
      rows: [],
      totals: [],
      notes: terms,
      header: template.header,
      footer: template.footer,
      ...marks,
      qr: null
    };
  if (kind === 'purchaseOrder' || kind === 'voucher' || kind === 'creditNote' || kind === 'payslip')
    return {
      ...otherSample(kind, date),
      notes: terms,
      header: template.header,
      footer: template.footer,
      ...marks,
      qr: null
    };
  if (kind === 'contract') {
    return {
      title: { en: 'Contract CON-001', ar: 'عقد CON-001' },
      facts: [
        { label: { en: 'Version', ar: 'الإصدار' }, value: '1' },
        ...(show('quotationRef') ? [{ label: { en: 'Quotation', ar: 'عرض السعر' }, value: 'QT-001' }] : [])
      ],
      columns: [
        { en: 'Payment', ar: 'الدفعة', width: 70 },
        { en: 'Percent', ar: 'النسبة', width: 30, number: true }
      ],
      rows: [
        [{ en: 'Advance', ar: 'دفعة مقدمة' }, '50%'],
        [{ en: 'On handover', ar: 'عند التسليم' }, '50%']
      ],
      totals: [{ label: { en: 'Total (AED)', ar: 'الإجمالي بالدرهم' }, value: money(net + vat) }],
      notes: terms,
      header: template.header,
      footer: template.footer,
      ...marks,
      qr: null
    };
  }
  let columns: PreviewColumn[] = [
    { en: kind === 'quotation' ? 'Item' : 'Description', ar: kind === 'quotation' ? 'البند' : 'البيان', width: 46 },
    { en: 'Qty', ar: 'الكمية', width: 12, number: true },
    { en: 'Unit price (AED)', ar: 'سعر الوحدة', width: 21, number: true },
    { en: 'Amount (AED)', ar: 'المبلغ', width: 21, number: true }
  ];
  let rows: (string | L)[][] = lines.map((l) => [l.name, String(l.qty), money(l.unit), money(l.qty * l.unit)]);
  if (kind === 'quotation') {
    const hidden = [!show('qty') && 1, !show('unitPrice') && 2].filter((i): i is number => i !== false);
    hidden.forEach((i) => (columns[0] = { ...columns[0], width: columns[0].width + columns[i].width }));
    columns = columns.filter((_, i) => !hidden.includes(i));
    rows = rows.map((r) => r.filter((_, i) => !hidden.includes(i)));
  }
  const totals = [
    { label: { en: 'Net', ar: 'الصافي' }, value: money(net) },
    { label: { en: 'VAT 5%', ar: 'ضريبة القيمة المضافة' }, value: money(vat) },
    { label: { en: 'Total (AED)', ar: 'الإجمالي بالدرهم' }, value: money(net + vat) }
  ];
  if (kind === 'quotation')
    return {
      title: { en: 'Quotation QT-001', ar: 'عرض سعر QT-001' },
      facts: [
        { label: { en: 'Date', ar: 'التاريخ' }, value: date },
        ...(show('validUntil') ? [{ label: { en: 'Valid until', ar: 'صالح حتى' }, value: '2027-01-11' }] : [])
      ],
      columns,
      rows,
      totals,
      notes: [
        ...(show('paymentSchedule')
          ? [
              { en: 'Advance: 50%', ar: 'دفعة مقدمة: 50%' },
              { en: 'On handover: 50%', ar: 'عند التسليم: 50%' }
            ]
          : []),
        ...terms,
        ...bank
      ],
      header: template.header,
      footer: template.footer,
      ...marks,
      qr: null
    };
  return {
    title:
      kind === 'proforma'
        ? { en: 'Proforma invoice', ar: 'فاتورة مبدئية' }
        : { en: 'Tax invoice', ar: 'فاتورة ضريبية' },
    facts: [
      { label: { en: 'No.', ar: 'رقم' }, value: 'INV-001' },
      { label: { en: 'Date', ar: 'التاريخ' }, value: date }
    ],
    columns,
    rows,
    totals,
    notes: [...bank, ...(show('notes') ? terms : [])],
    header: template.header,
    footer: template.footer,
    ...marks,
    qr:
      kind === 'invoice' && show('qr')
        ? qrText(
            { legalName: company.legalName ?? { en: '', ar: '' }, trn: company.trn ?? '' },
            'INV-001',
            `${date}T09:00:00+04:00`,
            net + vat,
            vat
          )
        : null
  };
}

/** The sample of the kinds the API lays out in OfficialDocuments::sample (purchase order, vouchers, credit note, payslip). */
function otherSample(
  kind: 'purchaseOrder' | 'voucher' | 'creditNote' | 'payslip',
  date: string
): Pick<DocumentPreview, 'title' | 'facts' | 'columns' | 'rows' | 'totals'> {
  const titles = {
    purchaseOrder: { en: 'Purchase order PO-001', ar: 'أمر شراء PO-001' },
    voucher: { en: 'Receipt voucher', ar: 'سند قبض' },
    creditNote: { en: 'Tax credit note', ar: 'إشعار دائن ضريبي' },
    payslip: { en: 'Payslip', ar: 'قسيمة راتب' }
  };
  const facts = [
    { label: { en: 'No.', ar: 'رقم' }, value: 'PREVIEW' },
    { label: { en: 'Date', ar: 'التاريخ' }, value: date }
  ];
  if (kind === 'purchaseOrder')
    return {
      title: titles[kind],
      facts,
      columns: [
        { en: 'Item', ar: 'البند', width: 46 },
        { en: 'Qty', ar: 'الكمية', width: 12, number: true },
        { en: 'Unit price (AED)', ar: 'سعر الوحدة', width: 21, number: true },
        { en: 'Amount (AED)', ar: 'المبلغ', width: 21, number: true }
      ],
      rows: [[{ en: 'Solid-core timber door', ar: 'باب خشب مصمت' }, '2', money(1050), money(2100)]],
      totals: [{ label: { en: 'Total (AED)', ar: 'الإجمالي بالدرهم' }, value: money(2100) }]
    };
  return {
    title: titles[kind],
    facts,
    columns: [
      { en: 'Item', ar: 'البند', width: 70 },
      { en: 'Amount (AED)', ar: 'المبلغ بالدرهم', width: 30, number: true }
    ],
    rows:
      kind === 'payslip'
        ? [
            [{ en: 'Basic salary', ar: 'الراتب الأساسي' }, money(8000)],
            [{ en: 'Allowances', ar: 'البدلات' }, money(2000)]
          ]
        : [],
    totals: [{ label: { en: 'Total (AED)', ar: 'الإجمالي بالدرهم' }, value: money(kind === 'payslip' ? 10000 : 2100) }]
  };
}
