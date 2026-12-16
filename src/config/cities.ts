import type { BranchId, City } from '../types/domain';

export const cities: City[] = [
  { id: 'dubai', name: { en: 'Dubai', ar: 'دبي' }, country: 'AE', center: { lat: 25.2048, lng: 55.2708 } },
  { id: 'abuDhabi', name: { en: 'Abu Dhabi', ar: 'أبوظبي' }, country: 'AE', center: { lat: 24.4539, lng: 54.3773 } },
  { id: 'sharjah', name: { en: 'Sharjah', ar: 'الشارقة' }, country: 'AE', center: { lat: 25.3463, lng: 55.4209 } },
  { id: 'ajman', name: { en: 'Ajman', ar: 'عجمان' }, country: 'AE', center: { lat: 25.4052, lng: 55.5136 } },
  {
    id: 'rasAlKhaimah',
    name: { en: 'Ras Al Khaimah', ar: 'رأس الخيمة' },
    country: 'AE',
    center: { lat: 25.8007, lng: 55.9762 }
  },
  { id: 'alAin', name: { en: 'Al Ain', ar: 'العين' }, country: 'AE', center: { lat: 24.2075, lng: 55.7447 } },
  { id: 'fujairah', name: { en: 'Fujairah', ar: 'الفجيرة' }, country: 'AE', center: { lat: 25.1288, lng: 56.3265 } },
  {
    id: 'ummAlQuwain',
    name: { en: 'Umm Al Quwain', ar: 'أم القيوين' },
    country: 'AE',
    center: { lat: 25.5647, lng: 55.5552 }
  }
];

export const cityById = Object.fromEntries(cities.map((c) => [c.id, c])) as Record<string, City>;

export const branches = [
  { id: 'dubai', name: { en: 'Dubai HQ', ar: 'المقر الرئيسي – دبي' } },
  { id: 'abuDhabi', name: { en: 'Abu Dhabi', ar: 'أبوظبي' } }
] as const;

/** Abu Dhabi emirate (Abu Dhabi city and Al Ain) is served by the Abu Dhabi branch; the rest by Dubai HQ. */
export function branchForCity(cityId: string): BranchId {
  return cityId === 'abuDhabi' || cityId === 'alAin' ? 'abuDhabi' : 'dubai';
}
