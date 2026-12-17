import type { L } from '@/i18n/config';
import { servicePhotos, type Photo } from './photos';

export type ServiceIcon = 'building' | 'fitout' | 'infrastructure' | 'mep' | 'design' | 'maintenance';

export interface Service {
  id: string;
  icon: ServiceIcon;
  title: L;
  text: L;
  tags: L[];
  photo: Photo;
  featured?: boolean;
}

export const services: Service[] = [
  {
    id: 'building',
    icon: 'building',
    photo: servicePhotos.building,
    featured: true,
    title: { en: 'Building construction', ar: 'إنشاء المباني' },
    text: {
      en: 'Villas, residential and commercial buildings, delivered from excavation and foundations to the last coat of paint.',
      ar: 'فلل ومبانٍ سكنية وتجارية، ننفّذها من الحفر والأساسات حتى آخر طبقة دهان.'
    },
    tags: [
      { en: 'Concrete & structure', ar: 'الخرسانة والهيكل' },
      { en: 'Masonry', ar: 'أعمال البناء' },
      { en: 'Waterproofing', ar: 'العزل المائي' },
      { en: 'Finishes', ar: 'التشطيبات' }
    ]
  },
  {
    id: 'fitout',
    icon: 'fitout',
    photo: servicePhotos.fitout,
    title: { en: 'Fit-out & renovation', ar: 'التشطيبات والترميم' },
    text: {
      en: 'Offices, retail, hospitality and homes, fitted out or renewed with minimal disruption.',
      ar: 'مكاتب ومحلات وفنادق ومنازل، نجهّزها أو نجدّدها بأقل قدر من الإزعاج.'
    },
    tags: [
      { en: 'Gypsum & ceilings', ar: 'الجبس والأسقف' },
      { en: 'Joinery', ar: 'النجارة' },
      { en: 'Flooring', ar: 'الأرضيات' }
    ]
  },
  {
    id: 'infrastructure',
    icon: 'infrastructure',
    photo: servicePhotos.infrastructure,
    title: { en: 'Infrastructure & site works', ar: 'البنية التحتية وأعمال الموقع' },
    text: {
      en: 'Earthworks, roads, utilities and external works that get a site ready and keep it running.',
      ar: 'أعمال الحفر والطرق والمرافق والأعمال الخارجية التي تُجهّز الموقع وتُبقيه يعمل.'
    },
    tags: [
      { en: 'Earthworks', ar: 'أعمال الحفر' },
      { en: 'Roads & paving', ar: 'الطرق والرصف' },
      { en: 'Drainage & utilities', ar: 'الصرف والمرافق' }
    ]
  },
  {
    id: 'mep',
    icon: 'mep',
    photo: servicePhotos.mep,
    title: { en: 'MEP works', ar: 'الأعمال الكهروميكانيكية' },
    text: {
      en: 'Electrical, plumbing and drainage, HVAC and fire fighting, installed, tested and commissioned.',
      ar: 'الكهرباء والسباكة والصرف والتكييف ومكافحة الحريق، تركيبًا واختبارًا وتشغيلًا.'
    },
    tags: [
      { en: 'Electrical', ar: 'الكهرباء' },
      { en: 'HVAC', ar: 'التكييف' },
      { en: 'Fire fighting', ar: 'مكافحة الحريق' }
    ]
  },
  {
    id: 'design',
    icon: 'design',
    photo: servicePhotos.design,
    title: { en: 'Design & build', ar: 'التصميم والتنفيذ' },
    text: {
      en: 'One contract and one team from concept to handover, with value engineering and authority approvals.',
      ar: 'عقد واحد وفريق واحد من الفكرة حتى التسليم، مع الهندسة القيمية واعتمادات الجهات الرسمية.'
    },
    tags: [
      { en: 'Design management', ar: 'إدارة التصميم' },
      { en: 'Value engineering', ar: 'الهندسة القيمية' },
      { en: 'Permits', ar: 'التراخيص' }
    ]
  },
  {
    id: 'maintenance',
    icon: 'maintenance',
    photo: servicePhotos.maintenance,
    title: { en: 'Maintenance & AMC', ar: 'الصيانة والعقود السنوية' },
    text: {
      en: 'Annual maintenance contracts, preventive visits and fast call-outs that protect your asset after handover.',
      ar: 'عقود صيانة سنوية وزيارات وقائية واستجابة سريعة تحمي منشأتك بعد التسليم.'
    },
    tags: [
      { en: 'Preventive visits', ar: 'زيارات وقائية' },
      { en: 'Call-outs', ar: 'بلاغات طارئة' },
      { en: 'Warranty', ar: 'الضمان' }
    ]
  }
];
