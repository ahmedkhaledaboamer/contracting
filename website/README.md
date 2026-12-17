# Apexaora Contracting website

The public website of Apexaora Contracting, a building contractor in the UAE (Building a Better Tomorrow). It is one page with eleven sections, in English and Arabic (right to left), in a light theme (the default) and a dark theme. Its pictures are real photographs, most of them taken in Dubai and Abu Dhabi.

Three features stand out:

- **Instant cost estimator.** A visitor picks the project type, area, finish and emirate. The page shows an indicative budget range, a programme length, the usual payment plan and where the budget goes. One click carries the result into the enquiry form.
- **Client portal preview.** A live-looking view of what a client follows in the portal: progress, the S-curve, site reports, safety. It links to the ERP's client portal once that is online.
- **Before & after.** A slider over two photos: a site before work starts and after handover. The visitor drags the handle (or uses the arrow keys) and picks one of three project types.

Enquiries from the contact form are sent as JSON to a webhook of your choice, such as a CRM, an automation tool or the ERP.

## Run it

Node.js 20.9 or later. The site is the `website/` folder of the repository; the ERP is next to it in `erp/`. Run every command from `website/`.

```bash
cd website
npm install
npm run dev            # development, on http://localhost:3000
npm run build          # production build
npm start              # serves the build on port 3000 (npm start -- -p 8080 for another port)
npm run lint
npm run typecheck      # type check
```

## Settings

Copy `.env.example` to `.env.local` and fill it in. On a host, set the same variables in its settings.

| Variable                 | What it does                                                                                                                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`   | The site's public address, such as `https://www.apexaora.ae`. Used in links shared on social media, the sitemap and search results. Defaults to `https://www.apexaora.ae`.                                                                    |
| `NEXT_PUBLIC_PORTAL_URL` | The address of the ERP's client portal. When set, the portal section links to it. When empty, its button reads "Request portal access" and leads to the contact form.                                                                         |
| `LEADS_WEBHOOK_URL`      | Where enquiries are sent (see [Enquiries](#enquiries)). **Required in production**: without it the form tells visitors that sending failed, so that no enquiry is silently lost. In development, enquiries are only printed in the terminal. |
| `GOOGLE_SITE_VERIFICATION` | Optional. The code Google Search Console gives for its "HTML tag" verification method (only the value inside `content="…"`). Once set, the pages carry the tag and the site can be verified, after which the sitemap can be submitted there. |

The two `NEXT_PUBLIC_` values and `GOOGLE_SITE_VERIFICATION` are written into the pages when the site is built: rebuild after changing them. `LEADS_WEBHOOK_URL` is read when an enquiry arrives.

## Before going live

Several parts of the site hold placeholder or sample content. Replace it with the company's real details:

| What                                                                                  | Where                                                                    |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Phone, WhatsApp, email, address, opening hours (and `postalAddress`, the same address in parts, which search engines read) | `src/config/site.ts`                                                     |
| Social profiles (each icon appears in the footer once its address is set)             | `site.social` in `src/config/site.ts`                                    |
| Privacy policy and terms: write the pages, then set their addresses to show the links | `site.legal` in `src/config/site.ts`                                     |
| The figures in the "In numbers" section                                               | `stats` in `src/content/company.ts`                                      |
| **Projects: sample entries, replace with real projects**                              | `src/content/projects.ts`                                                |
| **Photos: stock photos, replace the project photos with the company's own**           | `src/assets/photos/`, listed in `src/content/photos.ts`                  |
| **Before & after pairs: two similar sites each, replace with one real site per pair** | `beforeAfter` in `src/content/photos.ts`                                 |
| **Testimonials: sample quotes, replace with real quotes used with permission**        | `src/content/testimonials.ts`                                            |
| Estimator rates per m², emirate factors, programme lengths, trade split, payment plan | `src/lib/estimate.ts`                                                    |
| Portal preview data (a sample project, shown as an illustration)                      | `src/content/portal.ts`                                                  |
| Logo files                                                                            | `public/brand/` (`logo-mark` in the header, `logo-stacked`, `logo-full`) |

Do not publish the sample projects and testimonials as they are: visitors would take them for real work and real clients.

### Photos

The photos are real photographs from [Pexels](https://www.pexels.com/license/) (free for commercial use, no credit required), chosen to show construction in the UAE: Dubai and Abu Dhabi sites, the Dubai skyline and roads, villas and interiors. `src/content/photos.ts` lists each one with its alternative text in both languages and the address of its page on Pexels.

They are not the company's own work. The service and About photos can stay; the project photos and the before & after pairs should be replaced with photos of the company's real projects. Each before & after pair today joins two similar sites, not the same one: for the real thing, photograph one site twice from the same spot, before work and after handover. To change a photo, put the new file in `src/assets/photos/` under the same name (or add an import in `photos.ts`); the site resizes it and serves AVIF or WebP. Files of about 1600 px on the long side are enough, except the hero photo: it fills the screen, so it needs a landscape file about 2400 px wide, with the buildings towards one side (the other side fades into the page behind the text). The hero also shows where the photo was taken ("Dubai Marina" and its coordinates, in `Hero.tsx` and the dictionaries): change these with the photo.

## Enquiries

The contact form is handled on the server by `src/lib/actions.ts`:

1. The fields are checked: name, email, a phone number, project type, a message of at least 10 characters, and consent. Invalid fields are marked and keep their values.
2. Bots that fill in a hidden field get a normal-looking reply, and nothing is sent.
3. Each enquiry gets a reference such as `ENQ-261216-4F2A` (the date in the UAE), shown to the visitor.
4. The enquiry is sent with `POST` and `content-type: application/json` to `LEADS_WEBHOOK_URL`, with a 10-second timeout. If the webhook does not answer with a 2xx status, the visitor is asked to try again or to call, and what they typed stays in the form.

The JSON looks like this:

```json
{
  "ref": "ENQ-261216-4F2A",
  "receivedAt": "2026-12-16T06:59:06.923Z",
  "source": "website",
  "language": "en",
  "name": "Visitor name",
  "company": null,
  "email": "visitor@example.com",
  "phone": "+971 50 123 4567",
  "type": "villa",
  "typeLabel": "Villa",
  "emirate": "dubai",
  "emirateLabel": "Dubai",
  "budget": "1to5m",
  "budgetLabel": "AED 1M – 5M",
  "message": "Instant estimate: Villa · 450 m² · Premium finish · Dubai · AED 1.05M – 1.29M · about 10 months."
}
```

`type`, `emirate` and `budget` are fixed ids, the same in both languages. The `…Label` fields hold their English names. The message is in the visitor's language. When the visitor came from the estimator, the form arrives filled in with the estimate's type, emirate and budget band, and the message holds a summary of the estimate that the visitor can add to.

## The eleven sections

| #   | Section       | Files in `src/components/sections/`                                                                             |
| --- | ------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | Hero          | `Hero.tsx`                                                                                                      |
| 2   | In numbers    | `Stats.tsx`                                                                                                     |
| 3   | About         | `About.tsx`                                                                                                     |
| 4   | Services      | `Services.tsx`                                                                                                  |
| 5   | Projects      | `Projects.tsx`, `ProjectGallery.tsx` (filter and details window)                                                |
| 6   | Before & after | `BeforeAfter.tsx`, `BeforeAfterSlider.tsx`                                                                     |
| 7   | How we work   | `Process.tsx`, `ProcessStepper.tsx`                                                                             |
| 8   | Estimator     | `Estimator.tsx`, `EstimatorTool.tsx`; the calculation is in `src/lib/estimate.ts`                               |
| 9   | Client portal | `Portal.tsx`, `PortalMock.tsx`                                                                                  |
| 10  | Testimonials  | `Testimonials.tsx`, `TestimonialCarousel.tsx`                                                                   |
| 11  | Contact       | `Contact.tsx`, `EnquiryForm.tsx`                                                                                |

## How it is built

- **Stack:** Next.js 16 (App Router, Turbopack, Cache Components), React 19, Tailwind CSS 4, Motion, Lenis, Lucide icons, Zod.
- **Languages:** `/en` and `/ar` are built as static pages. A visit to `/` is redirected by `src/proxy.ts` to the language chosen before (the `apx-locale` cookie) or else to the browser's language. Interface text is in `src/i18n/dictionaries/en.ts` and `ar.ts`; content in `src/content/` gives each text in both languages as `{ en, ar }`.
- **Theme:** light by default. A visitor who switches to dark has the choice saved in the browser (`apx-theme`) and applied before the page is drawn, so the page never flashes the other theme. Brand colours and fonts are set in `src/app/globals.css`.
- **Opening screen:** on a visitor's first page in a browser session, a preloader shows the logo, a counter and a progress bar while the page loads, then lifts away like a curtain. It shows for at least 1.7 seconds and at most 6, and does not appear again until the visitor opens the site in a new session (the `apx-intro` key, in `src/lib/intro.ts`). Code: `src/components/layout/Preloader.tsx`, styles in `globals.css`.
- **Scrolling:** Lenis smooths mouse-wheel scrolling (phones keep their own touch scrolling), and menu links glide to their section. A bar at the top shows how far down the page the visitor is; a back-to-top button appears after the first screen; the hero photo moves slightly slower than the page. The scrollbar is restyled in the brand colours. Code: `SmoothScroll.tsx` and `ScrollProgress.tsx` in `src/components/layout/`, `Parallax.tsx` in `src/components/ui/`.
- **Search and sharing:** page titles and descriptions per language, written for searches such as "construction company Dubai" (`meta` in the dictionaries); `hreflang` links; a share image per language (`src/app/[lang]/opengraph-image.tsx`); `sitemap.xml` with the photos listed, so they can appear in image search; `robots.txt`; a web app manifest (`src/app/manifest.ts`); and schema.org data in `src/app/[lang]/page.tsx`, linking the company (`GeneralContractor`, with address, hours, languages and its six services), the website and the page. Reviews and ratings are left out of it on purpose: the testimonials are samples, and search engines penalise made-up reviews.
- **Speed:** the page is built in advance and nearly all of it is plain HTML; only the parts that react to the visitor (header, estimator, gallery, form and so on) load JavaScript. Points to keep when changing it:
  - Fonts are not preloaded (`src/app/fonts.ts`): each language page would otherwise fetch the other language's fonts too. Text shows at once in a fallback font and switches when the font arrives.
  - The fade-in of sections is done by `Reveal` (`src/components/ui/Reveal.tsx`), which only marks an element with `data-reveal`; a small script in `src/lib/reveal.ts` plays the animation when it scrolls into view, without React. Keep using `Reveal` for this rather than a Motion component.
  - Animate only `transform` and `opacity`. Blur filters, animated shadows and `backdrop-filter` make phones repaint on every frame: the frosted-glass effect (`.glass`) is applied only on computers with a mouse, and the glows behind sections are soft gradients, not blurs.
  - The hero photo is the one image loaded first (`preload` in `Hero.tsx`); every other image loads as it comes into view.
- **Accessibility:** keyboard use throughout, a skip link, labelled controls and form errors read out by screen readers. Animations stop for visitors who turned on "reduce motion"; for them there is no preloader, no smooth scrolling and no parallax.

Main folders:

```
src/
  app/            pages, layout, share image, sitemap, robots, 404 page
  components/
    sections/     the eleven sections
    layout/       header, footer, preloader, smooth scrolling, scroll progress, language and theme switches, WhatsApp button
    ui/           buttons, headings, counters and other small parts
  assets/photos/  the photographs (hero, about, services, projects, before & after)
  config/site.ts  company details
  content/        services, projects, photos, process steps, testimonials, form options, portal sample
  i18n/           languages and interface text
  lib/            enquiry handling, estimator calculation, preloader key, scroll fade-in script, helpers
  proxy.ts        sends / to /en or /ar
public/brand/     logo files
```

## Deploying

The site needs a Node.js server, for the language redirect and the enquiry form; it cannot be exported as plain files. Any host that runs Next.js will do, for example Vercel, or a server with `npm run build` and `npm start` behind a reverse proxy. Set the variables from [Settings](#settings) on the host before building.

On Vercel, import the repository as a new project and set its **Root Directory** to `website`. The ERP is a separate Vercel project on the same repository, with the root directory `erp`. `next.config.ts` pins the site's root to this folder (`turbopack.root`), so that a lockfile in a folder above it is never taken for the root.
