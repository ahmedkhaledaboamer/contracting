import type { L } from '@/i18n/config';

/** SAMPLE DATA for the portal preview: it illustrates what a client sees, for the sample project. */
export const portalDemo = {
  project: { en: 'Marina Business Tower', ar: 'برج مارينا للأعمال' } satisfies L,
  place: { en: 'Dubai Marina · G+22', ar: 'دبي مارينا · أرضي + 22' } satisfies L,
  progress: 68,
  planned: 71,
  safeDays: 212,
  milestone: { en: 'Level 15 slab', ar: 'بلاطة الطابق 15' } satisfies L,
  milestoneWhen: { en: 'in 6 days', ar: 'بعد 6 أيام' } satisfies L
};

export type FeedIcon = 'pour' | 'inspection' | 'safety' | 'certificate' | 'delivery';

export const portalFeed: { icon: FeedIcon; text: L; when: L }[] = [
  {
    icon: 'pour',
    text: { en: 'Level 14 slab poured: 420 m³', ar: 'صبّ بلاطة الطابق 14: 420 م³' },
    when: { en: '2 hours ago', ar: 'منذ ساعتين' }
  },
  {
    icon: 'inspection',
    text: { en: 'Inspection IR-142 approved: MEP first fix', ar: 'اعتماد طلب الفحص IR-142: التمديدات الأولى' },
    when: { en: '5 hours ago', ar: 'منذ 5 ساعات' }
  },
  {
    icon: 'safety',
    text: { en: 'Toolbox talk: working at height, 86 attendees', ar: 'محاضرة سلامة: العمل على ارتفاعات، 86 حاضرًا' },
    when: { en: 'Today, 7:00 am', ar: 'اليوم، 7:00 صباحًا' }
  },
  {
    icon: 'certificate',
    text: { en: 'Payment certificate No. 7 certified', ar: 'اعتماد المستخلص رقم 7' },
    when: { en: 'Yesterday', ar: 'أمس' }
  },
  {
    icon: 'delivery',
    text: { en: 'Curtain wall panels delivered: 64 units', ar: 'توريد ألواح الواجهة الزجاجية: 64 وحدة' },
    when: { en: 'Yesterday', ar: 'أمس' }
  }
];
