/** Product and company names. They stay the same in every language. */
export const APP_NAME = 'Apexaora ERP';

/**
 * The logo files in src/assets/brand, made from the Apexaora Contracting logo as supplied (silver and gold on light
 * grey) by cutting it out of its background, so it sits on the dark brand surfaces as well as on light ones.
 * - logo-full.(svg|png|webp): the mark beside APEXAORA / CONTRACTING, for the sidebar and other short spaces.
 * - logo-stacked.(svg|png|webp): the logo as designed, the mark over the words and the tagline, for the sign-in card.
 * - logo-mark.(svg|png|webp): the infinity mark alone, for the collapsed sidebar and the splash.
 * A missing file resolves to undefined, and the app shows the product name as text instead (the stacked logo falls
 * back to the full one). A vector version of the logo, when there is one, can replace these files under the same names.
 */
const files = import.meta.glob<string>('../assets/brand/*.{svg,png,webp}', {
  eager: true,
  query: '?url',
  import: 'default'
});
const fileStartingWith = (name: string) =>
  Object.entries(files).find(([path]) => path.split('/').pop()?.startsWith(name))?.[1];

export const brandAssets = {
  logo: fileStartingWith('logo-full'),
  stacked: fileStartingWith('logo-stacked'),
  mark: fileStartingWith('logo-mark')
};
export const hasBrandLogo = Boolean(brandAssets.logo);

/** The company letterhead (letterhead-*), around every printed document; undefined when a file is missing. */
export const letterhead = (() => {
  const header = fileStartingWith('letterhead-header');
  const footer = fileStartingWith('letterhead-footer');
  const watermark = fileStartingWith('letterhead-watermark');
  return header && footer && watermark ? { header, footer, watermark } : undefined;
})();

/** The full logo for printed documents, with no panel behind it; nothing on the letterhead, which carries the logo. */
export function printLogoHtml(): string {
  if (!brandAssets.logo || letterhead) return '';
  const src = new URL(brandAssets.logo, window.location.href).href;
  return (
    `<div style="margin-bottom:16px;-webkit-print-color-adjust:exact;print-color-adjust:exact">` +
    `<img src="${src}" alt="${APP_NAME}" style="display:block;height:48px;width:auto;object-fit:contain" /></div>`
  );
}
