import type { StaticImageData } from 'next/image';
import type { L } from '@/i18n/config';
import aboutSite from '@/assets/photos/about/dubai-construction-site.jpg';
import aboutSkyline from '@/assets/photos/about/dubai-skyline.jpg';
import communityAfter from '@/assets/photos/before-after/community-after.jpg';
import communityBefore from '@/assets/photos/before-after/community-before.jpg';
import towerAfter from '@/assets/photos/before-after/tower-after.jpg';
import towerBefore from '@/assets/photos/before-after/tower-before.jpg';
import villaAfter from '@/assets/photos/before-after/villa-after.jpg';
import villaBefore from '@/assets/photos/before-after/villa-before.jpg';
import hero from '@/assets/photos/hero/dubai-marina-towers.jpg';
import boutiqueHotel from '@/assets/photos/projects/boutique-hotel.jpg';
import communitySchool from '@/assets/photos/projects/community-school.jpg';
import logisticsPark from '@/assets/photos/projects/logistics-park.jpg';
import marinaTower from '@/assets/photos/projects/marina-tower.jpg';
import palmGrove from '@/assets/photos/projects/palm-grove.jpg';
import reemHq from '@/assets/photos/projects/reem-hq.jpg';
import serviceBuilding from '@/assets/photos/services/building.jpg';
import serviceDesign from '@/assets/photos/services/design.jpg';
import serviceFitout from '@/assets/photos/services/fitout.jpg';
import serviceInfrastructure from '@/assets/photos/services/infrastructure.jpg';
import serviceMaintenance from '@/assets/photos/services/maintenance.jpg';
import serviceMep from '@/assets/photos/services/mep.jpg';

/*
 * The site's photographs: real photos (no AI images), most of them taken in Dubai and Abu Dhabi, from Pexels
 * (free for commercial use, no attribution required: https://www.pexels.com/license/). `source` is each photo's page.
 *
 * They are STOCK PHOTOS, not the company's own work. Replace the project and before/after photos with photos of the
 * company's real projects before the site goes live (same file names in src/assets/photos/, or new imports here).
 */

export interface Photo {
  src: StaticImageData;
  alt: L;
  source: string;
  /** CSS object-position, when the subject is not in the middle. */
  position?: string;
}

export const photos: Record<'hero' | 'aboutSite' | 'aboutSkyline', Photo> = {
  hero: {
    src: hero,
    alt: {
      en: 'The towers of Dubai Marina against a clear blue sky',
      ar: 'أبراج دبي مارينا في سماء زرقاء صافية'
    },
    source: 'https://www.pexels.com/photo/concrete-high-rise-buildings-under-blue-sky-618079/'
  },
  aboutSite: {
    src: aboutSite,
    alt: {
      en: 'A busy construction site in Dubai with steel formwork, scaffolding and site crews',
      ar: 'موقع إنشاءات نشط في دبي بقوالب حديدية وسقالات وفرق عمل'
    },
    source: 'https://www.pexels.com/photo/busy-construction-site-with-steel-framework-37687676/'
  },
  aboutSkyline: {
    src: aboutSkyline,
    alt: { en: 'The Dubai skyline and the Burj Khalifa on a clear day', ar: 'أفق دبي وبرج خليفة في يوم صافٍ' },
    source: 'https://www.pexels.com/photo/dubai-skyline-featuring-burj-khalifa-34218532/',
    position: '58% 50%'
  }
};

export const servicePhotos = {
  building: {
    src: serviceBuilding,
    alt: {
      en: 'Tower cranes over a building under construction on a sunny day',
      ar: 'رافعات برجية فوق مبنى قيد الإنشاء في يوم مشمس'
    },
    source: 'https://www.pexels.com/photo/modern-construction-site-with-tower-cranes-36065437/'
  },
  fitout: {
    src: serviceFitout,
    alt: {
      en: 'A finished office fit-out with a reception lounge and meeting rooms',
      ar: 'مكتب بعد التشطيب بصالة استقبال وغرف اجتماعات'
    },
    source: 'https://www.pexels.com/photo/new-office-with-modern-interior-7534178/'
  },
  infrastructure: {
    src: serviceInfrastructure,
    alt: {
      en: 'A multi-level highway interchange and the Dubai Metro, seen from above',
      ar: 'تقاطع طرق متعدد المستويات ومترو دبي من الأعلى'
    },
    source: 'https://www.pexels.com/photo/aerial-view-of-complex-urban-highway-interchange-37404926/',
    position: '50% 55%'
  },
  mep: {
    src: serviceMep,
    alt: { en: 'Exposed air-conditioning ducts and services along a ceiling', ar: 'مجاري تكييف وتمديدات ظاهرة على امتداد السقف' },
    source: 'https://www.pexels.com/photo/gray-rod-and-pendant-lamps-on-ceiling-2464420/'
  },
  design: {
    src: serviceDesign,
    alt: { en: 'Two engineers in hard hats reviewing drawings', ar: 'مهندسان بخوذتين يراجعان المخططات' },
    source: 'https://www.pexels.com/photo/architects-looking-at-blueprint-6285152/',
    position: '50% 30%'
  },
  maintenance: {
    src: serviceMaintenance,
    alt: { en: 'A technician working on an electrical control panel', ar: 'فني يعمل على لوحة تحكم كهربائية' },
    source: 'https://www.pexels.com/photo/technician-working-on-electrical-control-panel-33694019/'
  }
} satisfies Record<string, Photo>;

export const projectPhotos = {
  'marina-tower': {
    src: marinaTower,
    alt: { en: 'A high-rise under construction with a tower crane on top', ar: 'برج قيد الإنشاء تعلوه رافعة برجية' },
    source: 'https://www.pexels.com/photo/high-rise-building-construction-with-crane-38142731/',
    position: '50% 40%'
  },
  'palm-grove': {
    src: palmGrove,
    alt: { en: 'A modern villa in Dubai with a pool and palm trees', ar: 'فيلا عصرية في دبي بمسبح وأشجار نخيل' },
    source: 'https://www.pexels.com/photo/white-and-brown-concrete-building-near-the-swimming-pool-10647324/'
  },
  'reem-hq': {
    src: reemHq,
    alt: {
      en: 'An open-plan office with glass-walled meeting rooms',
      ar: 'مكتب مفتوح بغرف اجتماعات بجدران زجاجية'
    },
    source: 'https://www.pexels.com/photo/modern-open-space-office-with-large-windows-28715052/'
  },
  'logistics-park': {
    src: logisticsPark,
    alt: { en: 'A highway interchange in Dubai seen from above', ar: 'تقاطع طرق في دبي من الأعلى' },
    source:
      'https://www.pexels.com/photo/an-aerial-photography-of-moving-cars-on-the-road-near-the-city-buildings-8319802/'
  },
  'boutique-hotel': {
    src: boutiqueHotel,
    alt: { en: 'A hotel hall with a patterned marble floor', ar: 'ردهة فندق بأرضية رخامية منقوشة' },
    source: 'https://www.pexels.com/photo/hall-in-a-luxury-hotel-19689235/'
  },
  'community-school': {
    src: communitySchool,
    alt: { en: 'A modern school building with a planted courtyard', ar: 'مبنى مدرسي حديث بفناء مزروع' },
    source: 'https://www.pexels.com/photo/a-large-building-with-a-courtyard-and-trees-15438555/',
    position: '50% 60%'
  }
} satisfies Record<string, Photo>;

export interface BeforeAfterPair {
  id: string;
  label: L;
  before: Photo & { caption: L };
  after: Photo & { caption: L };
}

/**
 * SAMPLE PAIRS for the before & after slider. Each pair joins two stock photos of similar sites, not the same site.
 * Replace them with the company's own photos of one site taken from the same spot before work and after handover.
 */
export const beforeAfter: BeforeAfterPair[] = [
  {
    id: 'community',
    label: { en: 'Villa community', ar: 'مجمّع فلل' },
    before: {
      src: communityBefore,
      alt: {
        en: 'Aerial view of a residential construction site in Abu Dhabi, with blocks rising on bare ground',
        ar: 'صورة جوية لموقع إنشاء سكني في أبوظبي، والمباني ترتفع على أرض جرداء'
      },
      caption: { en: 'Structures rising on a cleared plot', ar: 'الهياكل ترتفع على أرض ممهّدة' },
      source: 'https://www.pexels.com/photo/drone-shot-of-block-of-flats-11854077/'
    },
    after: {
      src: communityAfter,
      alt: {
        en: 'Aerial view of a finished villa community with pools, gardens and roads',
        ar: 'صورة جوية لمجمّع فلل مكتمل بمسابحه وحدائقه وطرقه'
      },
      caption: { en: 'Handed over: homes, roads and landscaping', ar: 'بعد التسليم: المنازل والطرق والحدائق' },
      source: 'https://www.pexels.com/photo/aerial-view-of-buildigns-1642125/'
    }
  },
  {
    id: 'tower',
    label: { en: 'High-rise tower', ar: 'برج شاهق' },
    before: {
      src: towerBefore,
      alt: {
        en: 'A concrete pump boom over columns and starter bars on a building site',
        ar: 'ذراع مضخة خرسانة فوق الأعمدة وأشاير الحديد في موقع بناء'
      },
      caption: { en: 'Columns, slabs and the concrete pump', ar: 'الأعمدة والبلاطات ومضخة الخرسانة' },
      source: 'https://www.pexels.com/photo/clear-sky-over-sunlit-construction-site-16241179/',
      position: '50% 72%'
    },
    after: {
      src: towerAfter,
      alt: {
        en: 'Finished glass towers in Dubai, with the Burj Khalifa in the distance',
        ar: 'أبراج زجاجية مكتملة في دبي، ويظهر برج خليفة في الأفق'
      },
      caption: { en: 'Glass façade, ready for tenants', ar: 'واجهات زجاجية جاهزة للمستأجرين' },
      source: 'https://www.pexels.com/photo/dubai-skyline-with-iconic-burj-khalifa-at-daytime-36345335/',
      position: '50% 70%'
    }
  },
  {
    id: 'villa',
    label: { en: 'Private villa', ar: 'فيلا خاصة' },
    before: {
      src: villaBefore,
      alt: {
        en: 'A site worker power-floating a freshly poured concrete slab, with palm trees behind the site',
        ar: 'عامل يسوّي بلاطة خرسانية مصبوبة حديثًا بآلة التسوية، وخلف الموقع أشجار نخيل'
      },
      caption: { en: 'Ground slab poured and power-floated', ar: 'صبّ البلاطة الأرضية وتسويتها' },
      source: 'https://www.pexels.com/photo/construction-workers-operating-concrete-finisher-31672890/'
    },
    after: {
      src: villaAfter,
      alt: {
        en: 'A finished contemporary villa in a Dubai community',
        ar: 'فيلا عصرية مكتملة في أحد مجمّعات دبي'
      },
      caption: { en: 'Handed over, ready to move in', ar: 'سُلّمت وجاهزة للسكن' },
      source: 'https://www.pexels.com/photo/modern-luxury-house-with-spacious-garage-entrance-34188579/'
    }
  }
];
