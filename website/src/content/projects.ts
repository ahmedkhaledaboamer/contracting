import type { L } from '@/i18n/config';
import { projectPhotos, type Photo } from './photos';

export type ProjectType = 'building' | 'fitout' | 'infrastructure';

export const projectTypes: { id: ProjectType; label: L }[] = [
  { id: 'building', label: { en: 'Building construction', ar: 'إنشاء المباني' } },
  { id: 'fitout', label: { en: 'Fit-out & renovation', ar: 'التشطيبات والترميم' } },
  { id: 'infrastructure', label: { en: 'Infrastructure', ar: 'البنية التحتية' } }
];

export interface Project {
  id: string;
  type: ProjectType;
  name: L;
  location: L;
  year: number;
  /** 100 when completed. */
  progress: number;
  size: L;
  duration: L;
  summary: L;
  scope: L[];
  highlights: L[];
  /** The card and dialog photo (see photos.ts). */
  photo: Photo;
}

/**
 * SAMPLE PROJECTS: illustrative entries to show the layout, with stock photos of similar UAE sites. Replace them with
 * the company's real projects and their own photos before the site goes live.
 */
export const projects: Project[] = [
  {
    id: 'marina-tower',
    type: 'building',
    name: { en: 'Marina Business Tower', ar: 'برج مارينا للأعمال' },
    location: { en: 'Dubai Marina, Dubai', ar: 'دبي مارينا، دبي' },
    year: 2026,
    progress: 68,
    size: { en: 'G+22 · 32,000 m²', ar: 'أرضي + 22 · 32,000 م²' },
    duration: { en: '26 months', ar: '26 شهرًا' },
    summary: {
      en: 'A 22-storey office tower with two basement levels, podium retail and a rooftop amenity deck.',
      ar: 'برج مكاتب من 22 طابقًا مع طابقين سفليين ومحلات تجارية في المنصة وسطح مجهّز بالمرافق.'
    },
    scope: [
      { en: 'Shoring, piling and raft foundation', ar: 'الدعامات والخوازيق واللبشة' },
      { en: 'Post-tensioned slabs', ar: 'بلاطات سابقة الشد' },
      { en: 'Curtain wall and MEP', ar: 'الواجهات الزجاجية والأعمال الكهروميكانيكية' }
    ],
    highlights: [
      { en: 'Floor cycle of 7 days', ar: 'دورة صب كل 7 أيام للطابق' },
      { en: '1.2M man-hours without a lost-time injury', ar: '1.2 مليون ساعة عمل دون إصابة مضيّعة للوقت' }
    ],
    photo: projectPhotos['marina-tower']
  },
  {
    id: 'palm-grove',
    type: 'building',
    name: { en: 'Palm Grove Villas', ar: 'فلل بالم جروف' },
    location: { en: 'Dubailand, Dubai', ar: 'دبي لاند، دبي' },
    year: 2025,
    progress: 100,
    size: { en: '24 villas · 18,400 m²', ar: '24 فيلا · 18,400 م²' },
    duration: { en: '18 months', ar: '18 شهرًا' },
    summary: {
      en: 'A gated community of 24 contemporary villas with landscaping, pools and a clubhouse.',
      ar: 'مجمّع مسوّر من 24 فيلا عصرية مع تنسيق للحدائق ومسابح ونادٍ اجتماعي.'
    },
    scope: [
      { en: 'Structure and finishes', ar: 'الهيكل والتشطيبات' },
      { en: 'Pools and landscaping', ar: 'المسابح وتنسيق الحدائق' },
      { en: 'Infrastructure and roads', ar: 'البنية التحتية والطرق' }
    ],
    highlights: [
      { en: 'Handed over three weeks early', ar: 'سُلّم قبل موعده بثلاثة أسابيع' },
      { en: 'Zero snag items at final handover', ar: 'لا ملاحظات عند التسليم النهائي' }
    ],
    photo: projectPhotos['palm-grove']
  },
  {
    id: 'reem-hq',
    type: 'fitout',
    name: { en: 'Al Reem Corporate HQ', ar: 'المقر الرئيسي في جزيرة الريم' },
    location: { en: 'Al Reem Island, Abu Dhabi', ar: 'جزيرة الريم، أبوظبي' },
    year: 2025,
    progress: 100,
    size: { en: '6,800 m² over 4 floors', ar: '6,800 م² على 4 طوابق' },
    duration: { en: '7 months', ar: '7 أشهر' },
    summary: {
      en: 'A full office fit-out for 650 staff: workspaces, boardrooms, a staff café and a data room.',
      ar: 'تشطيب كامل لمكاتب تتسع لـ 650 موظفًا: مساحات عمل وقاعات اجتماعات ومقهى للموظفين وغرفة بيانات.'
    },
    scope: [
      { en: 'Partitions, ceilings and joinery', ar: 'القواطع والأسقف والنجارة' },
      { en: 'Raised floors and MEP', ar: 'الأرضيات المرتفعة والأعمال الكهروميكانيكية' },
      { en: 'Audio-visual and lighting', ar: 'الأنظمة السمعية والبصرية والإضاءة' }
    ],
    highlights: [
      { en: 'Delivered while the client kept working', ar: 'نُفّذ بينما واصل العميل عمله' },
      { en: 'Sustainable materials throughout', ar: 'مواد مستدامة في كل المساحات' }
    ],
    photo: projectPhotos['reem-hq']
  },
  {
    id: 'logistics-park',
    type: 'infrastructure',
    name: { en: 'Logistics Park Roads & Utilities', ar: 'طرق ومرافق المجمّع اللوجستي' },
    location: { en: 'Sharjah', ar: 'الشارقة' },
    year: 2026,
    progress: 42,
    size: { en: '3.2 km of roads', ar: '3.2 كم من الطرق' },
    duration: { en: '14 months', ar: '14 شهرًا' },
    summary: {
      en: 'Internal roads, storm-water drainage, water and power networks for a 40-hectare logistics park.',
      ar: 'طرق داخلية وتصريف لمياه الأمطار وشبكات مياه وكهرباء لمجمّع لوجستي مساحته 40 هكتارًا.'
    },
    scope: [
      { en: 'Earthworks and sub-base', ar: 'أعمال الحفر والطبقات الأساسية' },
      { en: 'Asphalt and kerbs', ar: 'الأسفلت والأرصفة' },
      { en: 'Drainage and utility networks', ar: 'شبكات الصرف والمرافق' }
    ],
    highlights: [
      { en: 'Phased to keep the park operating', ar: 'نُفّذ على مراحل لإبقاء المجمّع يعمل' },
      { en: 'Daily progress shared with the client', ar: 'إنجاز يومي يُشارك مع العميل' }
    ],
    photo: projectPhotos['logistics-park']
  },
  {
    id: 'boutique-hotel',
    type: 'fitout',
    name: { en: 'Saadiyat Boutique Hotel', ar: 'فندق السعديات البوتيكي' },
    location: { en: 'Saadiyat Island, Abu Dhabi', ar: 'جزيرة السعديات، أبوظبي' },
    year: 2024,
    progress: 100,
    size: { en: '96 keys · lobby & spa', ar: '96 غرفة · الردهة والسبا' },
    duration: { en: '10 months', ar: '10 أشهر' },
    summary: {
      en: 'Guest rooms, public areas and a spa finished to five-star standards.',
      ar: 'غرف النزلاء والمساحات العامة والسبا بتشطيبات بمستوى خمس نجوم.'
    },
    scope: [
      { en: 'Guest room fit-out', ar: 'تشطيب غرف النزلاء' },
      { en: 'Marble and bespoke joinery', ar: 'الرخام والنجارة حسب الطلب' },
      { en: 'Spa and wet areas', ar: 'السبا والمناطق الرطبة' }
    ],
    highlights: [
      { en: 'Mock-up room approved first time', ar: 'اعتُمدت الغرفة النموذجية من المرة الأولى' },
      { en: 'Opened on the planned date', ar: 'افتُتح في الموعد المخطط' }
    ],
    photo: projectPhotos['boutique-hotel']
  },
  {
    id: 'community-school',
    type: 'building',
    name: { en: 'Community School Campus', ar: 'حرم المدرسة المجتمعية' },
    location: { en: 'Al Zahya, Ajman', ar: 'الزاهية، عجمان' },
    year: 2024,
    progress: 100,
    size: { en: '12,500 m² · 1,400 students', ar: '12,500 م² · 1,400 طالب' },
    duration: { en: '16 months', ar: '16 شهرًا' },
    summary: {
      en: 'Classrooms, laboratories, a sports hall and shaded play areas for a K-12 school.',
      ar: 'فصول دراسية ومختبرات وصالة رياضية وملاعب مظللة لمدرسة من الروضة حتى الثانوية.'
    },
    scope: [
      { en: 'Structure and envelope', ar: 'الهيكل والغلاف الخارجي' },
      { en: 'Labs and sports hall', ar: 'المختبرات والصالة الرياضية' },
      { en: 'External works and shading', ar: 'الأعمال الخارجية والمظلات' }
    ],
    highlights: [
      { en: 'Ready for the new academic year', ar: 'جاهز لبداية العام الدراسي الجديد' },
      { en: 'Energy-efficient envelope', ar: 'غلاف خارجي موفّر للطاقة' }
    ],
    photo: projectPhotos['community-school']
  }
];
