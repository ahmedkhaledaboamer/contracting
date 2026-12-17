import { site } from '@/config/site';
import { WhatsAppIcon } from '@/components/ui/BrandIcons';

/** A floating WhatsApp button, the channel most UAE clients reach for first. */
export function WhatsAppButton({ label }: { label: string }) {
  return (
    <a
      href={`https://wa.me/${site.whatsapp}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className="fixed end-5 bottom-5 z-40 grid size-14 place-items-center rounded-full bg-[#25d366] text-white shadow-[0_12px_30px_-8px_rgb(37_211_102/0.7)] transition hover:scale-105 sm:end-7 sm:bottom-7"
    >
      <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-[#25d366] opacity-25" />
      <WhatsAppIcon className="relative size-7" />
    </a>
  );
}
