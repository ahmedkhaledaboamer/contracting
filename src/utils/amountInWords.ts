/** A dirham amount in words, as printed on invoices and receipt vouchers (FIN-05, FIN-07). */
const EN_ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen'
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function enBelow1000(n: number): string {
  const [h, r] = [Math.floor(n / 100), n % 100];
  const rest = r < 20 ? EN_ONES[r] : EN_TENS[Math.floor(r / 10)] + (r % 10 ? `-${EN_ONES[r % 10]}` : '');
  return [h ? `${EN_ONES[h]} hundred` : '', rest].filter(Boolean).join(' and ');
}

const AR_ONES = [
  '',
  'واحد',
  'اثنان',
  'ثلاثة',
  'أربعة',
  'خمسة',
  'ستة',
  'سبعة',
  'ثمانية',
  'تسعة',
  'عشرة',
  'أحد عشر',
  'اثنا عشر',
  'ثلاثة عشر',
  'أربعة عشر',
  'خمسة عشر',
  'ستة عشر',
  'سبعة عشر',
  'ثمانية عشر',
  'تسعة عشر'
];
const AR_TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const AR_HUNDREDS = [
  '',
  'مائة',
  'مائتان',
  'ثلاثمائة',
  'أربعمائة',
  'خمسمائة',
  'ستمائة',
  'سبعمائة',
  'ثمانمائة',
  'تسعمائة'
];

function arBelow1000(n: number): string {
  const [h, r] = [Math.floor(n / 100), n % 100];
  const rest = r < 20 ? AR_ONES[r] : [AR_ONES[r % 10], AR_TENS[Math.floor(r / 10)]].filter(Boolean).join(' و');
  return [AR_HUNDREDS[h], rest].filter(Boolean).join(' و');
}

/** "three thousands" in Arabic: one, two, three to ten and the rest each have their own form. */
function arGroup(n: number, [one, two, few, many]: string[]): string {
  if (n === 1) return one;
  if (n === 2) return two;
  const last = n % 100;
  return `${arBelow1000(n)} ${last >= 3 && last <= 10 ? few : many}`;
}

const GROUPS: { size: number; en: string; ar: string[] }[] = [
  { size: 1e9, en: 'billion', ar: ['مليار', 'ملياران', 'مليارات', 'مليار'] },
  { size: 1e6, en: 'million', ar: ['مليون', 'مليونان', 'ملايين', 'مليون'] },
  { size: 1e3, en: 'thousand', ar: ['ألف', 'ألفان', 'آلاف', 'ألف'] }
];

function words(n: number, lang: 'en' | 'ar'): string {
  if (n === 0) return lang === 'ar' ? 'صفر' : 'zero';
  const parts: string[] = [];
  let left = n;
  GROUPS.forEach(({ size, en, ar }) => {
    const count = Math.floor(left / size);
    left %= size;
    if (count) parts.push(lang === 'ar' ? arGroup(count, ar) : `${enBelow1000(count)} ${en}`);
  });
  if (left) parts.push(lang === 'ar' ? arBelow1000(left) : enBelow1000(left));
  return parts.join(lang === 'ar' ? ' و' : ' ');
}

export function amountInWords(amount: number, lang: 'en' | 'ar'): string {
  const total = Math.round(Math.abs(amount) * 100);
  const [dirhams, fils] = [Math.floor(total / 100), total % 100];
  if (lang === 'ar')
    return `فقط ${words(dirhams, 'ar')} درهم إماراتي${fils ? ` و${words(fils, 'ar')} فلس` : ''} لا غير`;
  const text = `UAE dirhams ${words(dirhams, 'en')}${fils ? ` and ${words(fils, 'en')} fils` : ''} only`;
  return text;
}
