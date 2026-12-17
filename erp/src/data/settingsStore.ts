import type { FixedLists, MessageTemplate, SalesTargetSettings, TemplateTestSend } from '../types/settings';
import { defaultFixedLists } from '../config/fixedLists';

/**
 * Settings › Fixed lists, Templates and Targets: the in-memory records the mock API serves. The rules that change
 * them live in src/features/settings/engine.ts.
 */
export const fixedLists: FixedLists = defaultFixedLists();

const SEEDED_AT = '2026-10-01T08:00:00.000Z';

type Seed = [
  id: string,
  channel: MessageTemplate['channel'],
  usedFor: MessageTemplate['usedFor'],
  name: string,
  body: [en: string, ar: string],
  subject?: [en: string, ar: string],
  extra?: Partial<MessageTemplate>
];

const seeds: Seed[] = [
  /* SMS: individual clients (B2C). */
  [
    'sms-sign',
    'sms',
    'signingLink',
    'Signing link',
    [
      '{{company.name}}: your quotation and contract {{contract.number}} are ready to review and sign: {{link}}',
      '{{company.name}}: عرض السعر والعقد {{contract.number}} جاهزان للمراجعة والتوقيع: {{link}}'
    ]
  ],
  [
    'sms-pay',
    'sms',
    'paymentLink',
    'Payment link – first installment',
    [
      '{{company.name}}: your first installment for {{contract.number}} is ready to pay: {{link}}',
      '{{company.name}}: الدفعة الأولى للعقد {{contract.number}} جاهزة للسداد: {{link}}'
    ]
  ],
  [
    'sms-before',
    'sms',
    'installmentBefore',
    'Installment – 3 days before',
    [
      'Hi {{client.firstName}}, a reminder from {{company.name}}: {{installment.amount}} is due on {{installment.dueDate}}. Pay here: {{link}}',
      'مرحباً {{client.firstName}}، تذكير من {{company.name}}: يستحق مبلغ {{installment.amount}} بتاريخ {{installment.dueDate}}. للسداد: {{link}}'
    ]
  ],
  [
    'sms-before-short',
    'sms',
    'installmentBefore',
    'Installment – short reminder',
    [
      '{{company.name}}: {{installment.amount}} due {{installment.dueDate}}. {{link}}',
      '{{company.name}}: مبلغ {{installment.amount}} مستحق في {{installment.dueDate}}. {{link}}'
    ],
    undefined,
    { isDefault: false, active: false }
  ],
  [
    'sms-due',
    'sms',
    'installmentDue',
    'Installment – due today',
    [
      'Hi {{client.firstName}}, your installment of {{installment.amount}} is due today. Pay securely here: {{link}} – {{company.name}}',
      'مرحباً {{client.firstName}}، قسطك بقيمة {{installment.amount}} مستحق اليوم. للسداد الآمن: {{link}} – {{company.name}}'
    ]
  ],
  [
    'sms-overdue',
    'sms',
    'installmentOverdue',
    'Installment – overdue',
    [
      'Hi {{client.firstName}}, your installment of {{installment.amount}} was due on {{installment.dueDate}} and is still open. Please pay here: {{link}} or call {{agent.firstName}}. – {{company.name}}',
      'مرحباً {{client.firstName}}، قسطك بقيمة {{installment.amount}} كان مستحقاً في {{installment.dueDate}} ولم يُسدَّد بعد. يرجى السداد عبر: {{link}} أو التواصل مع {{agent.firstName}}. – {{company.name}}'
    ]
  ],
  [
    'sms-survey',
    'sms',
    'surveyFollowUp',
    'Thank you after the site survey',
    [
      'Hi {{client.firstName}}, thank you for having us on site today. {{agent.firstName}} from {{company.name}} will send your quotation shortly.',
      'مرحباً {{client.firstName}}، شكراً لاستقبالنا في الموقع اليوم. سيرسل لك {{agent.firstName}} من {{company.name}} عرض السعر قريباً.'
    ]
  ],
  [
    'sms-quote',
    'sms',
    'quotationSent',
    'Quotation sent',
    [
      'Hi {{client.firstName}}, your quotation {{quotation.number}} for {{quotation.total}} is ready. Questions? Call {{agent.firstName}}. – {{company.name}}',
      'مرحباً {{client.firstName}}، عرض السعر {{quotation.number}} بقيمة {{quotation.total}} جاهز. لأي استفسار تواصل مع {{agent.firstName}}. – {{company.name}}'
    ]
  ],
  [
    'sms-handover',
    'sms',
    'handoverLink',
    'Handover certificate link',
    [
      '{{company.name}}: the handover certificate for {{project.code}} is ready to sign: {{link}}',
      '{{company.name}}: شهادة التسليم للمشروع {{project.code}} جاهزة للتوقيع: {{link}}'
    ]
  ],
  [
    'sms-ticket',
    'sms',
    'ticketConfirmation',
    'Service request received',
    [
      '{{company.name}}: we received your request {{ticket.code}} ({{ticket.subject}}). Our service team will contact you shortly.',
      '{{company.name}}: استلمنا طلبك {{ticket.code}} ({{ticket.subject}}). سيتواصل معك فريق الخدمة قريباً.'
    ]
  ],
  [
    'sms-amc',
    'sms',
    'amcRenewal',
    'AMC renewal reminder',
    [
      '{{company.name}}: your maintenance contract {{amc.code}} ends on {{amc.endDate}}. Reply or call us to renew and stay covered.',
      '{{company.name}}: ينتهي عقد الصيانة {{amc.code}} بتاريخ {{amc.endDate}}. تواصل معنا للتجديد والبقاء مشمولاً بالخدمة.'
    ]
  ],

  /* Email: companies, developers and hotels (B2B). */
  [
    'email-sign',
    'email',
    'signingLink',
    'Signing link',
    [
      'Dear {{client.name}},\n\nYour quotation and contract {{contract.number}} are ready to review and sign:\n{{link}}\n\nThe link opens both documents; please sign every page and tap Complete signing.\n\nKind regards,\n{{agent.name}}\n{{company.name}}',
      'السادة {{client.name}}،\n\nعرض السعر والعقد {{contract.number}} جاهزان للمراجعة والتوقيع:\n{{link}}\n\nيفتح الرابط المستندين معاً؛ يرجى توقيع كل الصفحات ثم الضغط على «إكمال التوقيع».\n\nمع خالص التحية،\n{{agent.name}}\n{{company.name}}'
    ],
    ['Contract {{contract.number}} is ready to sign', 'العقد {{contract.number}} جاهز للتوقيع']
  ],
  [
    'email-pay',
    'email',
    'paymentLink',
    'Payment link – first installment',
    [
      'Dear {{client.name}},\n\nThank you for signing contract {{contract.number}}. Your first installment of {{installment.amount}} is ready to pay:\n{{link}}\n\nWork starts once it is received.\n\nKind regards,\n{{agent.name}}\n{{company.name}}',
      'السادة {{client.name}}،\n\nشكراً لتوقيع العقد {{contract.number}}. الدفعة الأولى بقيمة {{installment.amount}} جاهزة للسداد:\n{{link}}\n\nتبدأ الأعمال فور استلامها.\n\nمع خالص التحية،\n{{agent.name}}\n{{company.name}}'
    ],
    ['First installment for {{contract.number}}', 'الدفعة الأولى للعقد {{contract.number}}']
  ],
  [
    'email-before',
    'email',
    'installmentBefore',
    'Installment – before due date',
    [
      'Dear {{client.name}},\n\nA friendly reminder that {{installment.amount}} on contract {{contract.number}} is due on {{installment.dueDate}}.\nPay online: {{link}}\n\nKind regards,\nAccounts – {{company.name}}',
      'السادة {{client.name}}،\n\nنذكّركم بأن مبلغ {{installment.amount}} على العقد {{contract.number}} يستحق بتاريخ {{installment.dueDate}}.\nللسداد الإلكتروني: {{link}}\n\nمع خالص التحية،\nالحسابات – {{company.name}}'
    ],
    ['Installment due on {{installment.dueDate}}', 'قسط مستحق بتاريخ {{installment.dueDate}}']
  ],
  [
    'email-due',
    'email',
    'installmentDue',
    'Installment – due today',
    [
      'Dear {{client.name}},\n\n{{installment.amount}} on contract {{contract.number}} is due today.\nPay online: {{link}}\n\nKind regards,\nAccounts – {{company.name}}',
      'السادة {{client.name}}،\n\nمبلغ {{installment.amount}} على العقد {{contract.number}} مستحق اليوم.\nللسداد الإلكتروني: {{link}}\n\nمع خالص التحية،\nالحسابات – {{company.name}}'
    ],
    ['Installment due today – {{contract.number}}', 'قسط مستحق اليوم – {{contract.number}}']
  ],
  [
    'email-overdue',
    'email',
    'installmentOverdue',
    'Installment – overdue',
    [
      'Dear {{client.name}},\n\nOur records show {{installment.amount}} on contract {{contract.number}} was due on {{installment.dueDate}} and is still open. Please arrange payment: {{link}}\n\nIf you have already paid, please ignore this message.\n\nKind regards,\nAccounts – {{company.name}}',
      'السادة {{client.name}}،\n\nتشير سجلاتنا إلى أن مبلغ {{installment.amount}} على العقد {{contract.number}} كان مستحقاً بتاريخ {{installment.dueDate}} ولم يُسدَّد بعد. يرجى السداد: {{link}}\n\nإن كنتم قد سددتم بالفعل فيرجى تجاهل هذه الرسالة.\n\nمع خالص التحية،\nالحسابات – {{company.name}}'
    ],
    ['Overdue installment – {{contract.number}}', 'قسط متأخر – {{contract.number}}']
  ],
  [
    'email-survey',
    'email',
    'surveyFollowUp',
    'Follow-up after site survey',
    [
      'Dear {{client.name}},\n\nThank you for your time during the site survey. We are preparing the bill of quantities and will send quotation {{quotation.number}} shortly.\n\nKind regards,\n{{agent.name}}\n{{company.name}}',
      'السادة {{client.name}}،\n\nشكراً لوقتكم خلال معاينة الموقع. نعمل على إعداد جدول الكميات وسنرسل عرض السعر {{quotation.number}} قريباً.\n\nمع خالص التحية،\n{{agent.name}}\n{{company.name}}'
    ],
    ['Thank you – next steps after the site survey', 'شكراً لكم – الخطوات التالية بعد المعاينة']
  ],
  [
    'email-quote',
    'email',
    'quotationSent',
    'Quotation sent',
    [
      'Dear {{client.name}},\n\nPlease find quotation {{quotation.number}} for {{quotation.total}} (including VAT).\n\nI am happy to walk you through it.\n\nKind regards,\n{{agent.name}}\n{{company.name}}',
      'السادة {{client.name}}،\n\nمرفق عرض السعر {{quotation.number}} بقيمة {{quotation.total}} (شامل ضريبة القيمة المضافة).\n\nيسعدني شرحه لكم بالتفصيل.\n\nمع خالص التحية،\n{{agent.name}}\n{{company.name}}'
    ],
    ['Quotation {{quotation.number}}', 'عرض السعر {{quotation.number}}']
  ],
  [
    'email-handover',
    'email',
    'handoverLink',
    'Handover certificate link',
    [
      'Dear {{client.name}},\n\nProject {{project.code}} is complete and has passed its final inspection. Please review and sign the handover certificate:\n{{link}}\n\nThe {{warranty.months}}-month defects liability period starts on the signing date.\n\nKind regards,\n{{company.name}}',
      'السادة {{client.name}}،\n\nاكتمل المشروع {{project.code}} واجتاز الفحص النهائي. يرجى مراجعة شهادة التسليم وتوقيعها:\n{{link}}\n\nتبدأ فترة ضمان العيوب لمدة {{warranty.months}} شهراً من تاريخ التوقيع.\n\nمع خالص التحية،\n{{company.name}}'
    ],
    ['Handover certificate – {{project.code}}', 'شهادة التسليم – {{project.code}}']
  ],
  [
    'email-ticket',
    'email',
    'ticketConfirmation',
    'Service request received',
    [
      'Dear {{client.name}},\n\nWe have logged your request {{ticket.code}}: {{ticket.subject}}.\nOur service team will contact you within the agreed response time.\n\nKind regards,\nCustomer Service – {{company.name}}',
      'السادة {{client.name}}،\n\nسجّلنا طلبكم {{ticket.code}}: {{ticket.subject}}.\nسيتواصل معكم فريق الخدمة ضمن وقت الاستجابة المتفق عليه.\n\nمع خالص التحية،\nخدمة العملاء – {{company.name}}'
    ],
    ['Request {{ticket.code}} received', 'تم استلام الطلب {{ticket.code}}']
  ],
  [
    'email-amc',
    'email',
    'amcRenewal',
    'AMC renewal reminder',
    [
      'Dear {{client.name}},\n\nYour annual maintenance contract {{amc.code}} for project {{project.code}} ends on {{amc.endDate}}. Renew now to keep preventive visits and priority response.\n\nKind regards,\n{{company.name}}',
      'السادة {{client.name}}،\n\nينتهي عقد الصيانة السنوي {{amc.code}} للمشروع {{project.code}} بتاريخ {{amc.endDate}}. جدّدوا الآن للحفاظ على الزيارات الوقائية وأولوية الاستجابة.\n\nمع خالص التحية،\n{{company.name}}'
    ],
    ['Your maintenance contract {{amc.code}} ends soon', 'عقد الصيانة {{amc.code}} على وشك الانتهاء']
  ],

  /* Documents: printed and signed texts. */
  [
    'doc-quote-terms',
    'document',
    'quotationTerms',
    'Quotation validity and exclusions',
    [
      'This quotation stays open until it is cancelled or replaced by a newer version.\nWorks and items outside the listed scope and BOQ, authority fees and consultant charges are not included.\nAny change to the scope or quantities is priced as a variation and agreed before it is carried out.',
      'يظل عرض السعر ساريًا حتى إلغائه أو استبداله بنسخة أحدث.\nالأعمال والبنود خارج النطاق وجدول الكميات المذكورين، ورسوم الجهات الحكومية وأتعاب الاستشاري غير مشمولة.\nأي تغيير في نطاق الأعمال أو الكميات يُسعّر كأمر تغييري ويُتفق عليه قبل تنفيذه.'
    ]
  ],
  [
    'doc-contract-terms',
    'document',
    'contractTerms',
    'Contract terms – residential',
    [
      'Prices are fixed for the scope and approved drawings above. Variations are priced and agreed in writing before the work is done.\nThe client gives site access during working hours and obtains the permits and utility connections that are the owner’s responsibility.\nMaterials and equipment delivered to site remain the property of {{company.name}} until the related installment is paid.\nEither party may end the contract with written notice; work done to that date is payable.',
      'الأسعار ثابتة للنطاق والمخططات المعتمدة أعلاه، وأي أمر تغييري يُسعّر ويُتفق عليه كتابةً قبل تنفيذه.\nيوفر العميل الوصول للموقع خلال ساعات العمل، ويستخرج التصاريح وتوصيلات الخدمات التي تقع على عاتق المالك.\nتظل المواد والمعدات الموردة للموقع ملكاً لـ {{company.name}} حتى سداد الدفعة المرتبطة بها.\nيجوز لأي طرف إنهاء العقد بإشعار كتابي، ويُستحق سداد ما نُفّذ حتى تاريخه.'
    ]
  ],
  [
    'doc-handover',
    'document',
    'handoverText',
    'Handover statement',
    [
      'By signing, you confirm the works above were completed, inspected and handed over to you. The defects liability period starts on the signing date.',
      'بتوقيعك تؤكد أن الأعمال أعلاه نُفّذت وفُحصت وسُلّمت إليك، وتبدأ فترة ضمان العيوب من تاريخ التوقيع.'
    ]
  ],
  [
    'doc-invoice-notes',
    'document',
    'invoiceNotes',
    'Invoice notes',
    [
      'Please quote {{contract.number}} with your payment. Bank transfers take up to 2 working days to clear.',
      'يرجى ذكر رقم العقد {{contract.number}} عند السداد. قد يستغرق تأكيد التحويل البنكي حتى يومي عمل.'
    ]
  ]
];

export const messageTemplates: MessageTemplate[] = seeds.map(([id, channel, usedFor, name, body, subject, extra]) => ({
  id,
  channel,
  usedFor,
  name,
  body: { en: body[0], ar: body[1] },
  subject: subject ? { en: subject[0], ar: subject[1] } : undefined,
  isDefault: true,
  active: true,
  updatedAt: SEEDED_AT,
  ...extra
}));

/** "Send test to me": recorded only, nothing leaves the browser. */
export const templateTestSends: TemplateTestSend[] = [];

/**
 * Default monthly targets per sales engineer, and the months where an engineer has their own. Seeded so the
 * current month's won-value targets match what each engineer had before Settings › Targets existed.
 */
export const salesTargets: Omit<SalesTargetSettings, 'recommended'> = {
  // Close to what Settings › Targets recommends from the company's own history (won value and collections exactly;
  // activity counts a little above it, since the demo history has few logged activities).
  defaults: {
    newLeads: 5,
    followUps: 8,
    surveys: 3,
    quotationsSent: 2,
    dealsWon: 1,
    wonValue: 140_000,
    collections: 260_000
  },
  own: []
};
