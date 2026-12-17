/**
 * Company details shown on the site. PLACEHOLDERS: replace the address, phone, WhatsApp number, email and social
 * links with the real ones before the site goes live (the same placeholders are used in the ERP's company settings).
 */
export const site = {
  name: 'Apexaora Contracting',
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.apexaora.ae',
  /** The client portal of the ERP. Without it, the portal section offers to request access instead. */
  portalUrl: process.env.NEXT_PUBLIC_PORTAL_URL ?? '',
  phone: '+971 4 000 0000',
  phoneHref: 'tel:+97140000000',
  /** International format without "+" or spaces, for wa.me links. */
  whatsapp: '971500000000',
  email: 'info@apexaora.ae',
  address: {
    en: 'Business Bay, Dubai, United Arab Emirates',
    ar: 'الخليج التجاري، دبي، الإمارات العربية المتحدة'
  },
  hours: {
    en: 'Monday to Saturday, 8:00 am – 6:00 pm',
    ar: 'من الإثنين إلى السبت، 8:00 صباحًا – 6:00 مساءً'
  },
  /** The address in parts, for search engines (schema.org PostalAddress). Keep it in step with `address`. */
  postalAddress: {
    streetAddress: 'Business Bay',
    addressLocality: 'Dubai',
    addressRegion: 'Dubai',
    addressCountry: 'AE'
  },
  /** The same hours for search engines (schema.org openingHours). Keep it in step with `hours`. */
  openingHours: 'Mo-Sa 08:00-18:00',
  /** Profile addresses. A network left empty is not shown, so the site never links nowhere. */
  social: {
    linkedin: '',
    instagram: '',
    x: '',
    youtube: ''
  },
  /** Addresses of the privacy policy and the terms (pages to add). Each footer link appears once its address is set. */
  legal: {
    privacy: '',
    terms: ''
  }
} as const;
