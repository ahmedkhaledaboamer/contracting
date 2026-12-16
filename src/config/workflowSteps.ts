import type { WorkflowStepDef } from '../types/domain';

/** The 15-step hand-off chain from the source document. */
export const workflowSteps: WorkflowStepDef[] = [
  {
    key: 'receive',
    label: { en: 'Receive client', ar: 'استقبال العميل' },
    dept: 'marketing',
    record: { en: 'Inbound lead', ar: 'عميل محتمل' },
    sequence: 'lead',
    handoff: { en: 'Lead sent to Sales with campaign source', ar: 'إرسال العميل للمبيعات مع مصدر الحملة' }
  },
  {
    key: 'register',
    label: { en: 'Register client', ar: 'تسجيل العميل' },
    dept: 'sales',
    record: { en: 'Client record', ar: 'ملف العميل' },
    sequence: 'customer',
    handoff: { en: 'Site survey request created for Estimation', ar: 'إنشاء طلب معاينة لقسم الدراسات والعطاءات' }
  },
  {
    key: 'survey',
    label: { en: 'Site survey', ar: 'معاينة الموقع' },
    dept: 'presales',
    record: { en: 'Survey report', ar: 'تقرير المعاينة' },
    sequence: 'survey',
    handoff: { en: 'Survey measurements pre-filled into a new BOQ', ar: 'تعبئة قياسات المعاينة في جدول كميات جديد' }
  },
  {
    key: 'boq',
    label: { en: 'BOQ preparation', ar: 'إعداد BOQ' },
    dept: 'presales',
    record: { en: 'Bill of quantities', ar: 'جدول الكميات' },
    sequence: 'boq',
    handoff: {
      en: 'BOQ sent to the Technical Manager; once approved, its items become a draft quotation',
      ar: 'إرسال BOQ للمدير الفني، وبعد اعتماده تُنقل بنوده إلى مسودة عرض سعر'
    }
  },
  {
    key: 'quote',
    label: { en: 'Quotation preparation', ar: 'إعداد عرض السعر' },
    dept: 'sales',
    record: { en: 'Quotation', ar: 'عرض سعر' },
    sequence: 'quotation',
    handoff: {
      en: 'Payment schedule sent to Accounts for review, then to the GM for approval',
      ar: 'إرسال جدول السداد للحسابات للمراجعة ثم للمدير العام للاعتماد'
    }
  },
  {
    key: 'approval',
    label: { en: 'Quotation approval', ar: 'اعتماد العرض' },
    dept: 'management',
    record: { en: 'Approval', ar: 'اعتماد' },
    sequence: 'quotationApproval',
    handoff: { en: 'Approved quotation released for contract', ar: 'إصدار العرض المعتمد للتعاقد' }
  },
  {
    key: 'contract',
    label: { en: 'Contract registration', ar: 'تسجيل العقد' },
    dept: 'sales',
    record: { en: 'Contract', ar: 'عقد' },
    sequence: 'contract',
    handoff: {
      en: 'After the customer signs and the first payment is verified, the project goes to Site Execution',
      ar: 'بعد توقيع العميل والتحقق من الدفعة الأولى يُسلَّم المشروع لقسم التنفيذ والمواقع'
    }
  },
  {
    key: 'materials',
    label: { en: 'Material request', ar: 'طلب المواد' },
    dept: 'technical',
    record: { en: 'Material request', ar: 'طلب مواد' },
    sequence: 'materialRequest',
    handoff: { en: 'Purchase request generated for Procurement', ar: 'إنشاء طلب شراء لقسم المشتريات' }
  },
  {
    key: 'purchase',
    label: { en: 'Purchase approval', ar: 'اعتماد الشراء' },
    dept: 'procurement',
    record: { en: 'Purchase order', ar: 'أمر شراء' },
    sequence: 'purchaseOrder',
    handoff: {
      en: 'Supplier payment & client invoice posted to Accounts',
      ar: 'ترحيل دفعة المورد وفاتورة العميل للحسابات'
    }
  },
  {
    key: 'payment',
    label: { en: 'Payment recording', ar: 'تسجيل الدفعات' },
    dept: 'finance',
    record: { en: 'Payment receipt', ar: 'إيصال دفع' },
    sequence: 'payment',
    handoff: { en: 'Project financials updated, execution released', ar: 'تحديث ماليات المشروع وإطلاق التنفيذ' }
  },
  {
    key: 'execution',
    label: { en: 'Project execution', ar: 'تنفيذ المشروع' },
    dept: 'technical',
    record: { en: 'Project', ar: 'مشروع' },
    sequence: 'project',
    handoff: {
      en: 'Daily site reports shared with Project Management',
      ar: 'مشاركة التقارير اليومية مع إدارة المشاريع'
    }
  },
  {
    key: 'followup',
    label: { en: 'Execution follow-up', ar: 'متابعة التنفيذ' },
    dept: 'projects',
    record: { en: 'Progress report', ar: 'تقرير متابعة' },
    sequence: 'progressReport',
    handoff: { en: 'Testing checklist issued to Site Execution', ar: 'إصدار قائمة الاختبار لقسم التنفيذ والمواقع' }
  },
  {
    key: 'testing',
    label: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' },
    dept: 'technical',
    record: { en: 'Test report', ar: 'تقرير اختبار' },
    sequence: 'testChecklist',
    handoff: { en: 'Test reports attached to handover file', ar: 'إرفاق تقارير الاختبار بملف التسليم' }
  },
  {
    key: 'handover',
    label: { en: 'Project handover', ar: 'تسليم المشروع' },
    dept: 'projects',
    record: { en: 'Handover certificate', ar: 'شهادة تسليم' },
    sequence: 'handover',
    handoff: {
      en: 'Defects liability period started, AMC offer sent to Maintenance',
      ar: 'بدء فترة ضمان العيوب وإرسال عرض الصيانة'
    }
  },
  {
    key: 'amc',
    label: { en: 'Maintenance contract', ar: 'عقد الصيانة' },
    dept: 'maintenance',
    record: { en: 'AMC contract', ar: 'عقد صيانة سنوي' },
    sequence: 'amc',
    handoff: { en: 'Preventive visits auto-scheduled', ar: 'جدولة زيارات الصيانة الوقائية تلقائياً' }
  }
];
