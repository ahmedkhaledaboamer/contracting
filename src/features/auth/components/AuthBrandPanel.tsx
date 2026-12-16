import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { BriefcaseBusinessIcon, HardHatIcon, ReceiptTextIcon } from 'lucide-react';
import { BrandLogo } from '../../../components/layout/BrandMark';
import { APP_NAME } from '../../../config/brand';

const LINE = 'rgb(255 255 255 / 0.32)';
const FAINT = 'rgb(255 255 255 / 0.14)';
const GOLD = '#e9bc68';
const PURPLE = '#a855f7';
const BLUE = '#3b82f6';

/** Window grid of a building: faint panes, a few lit in gold. */
function Windows({ x, y, cols, rows, lit = [] }: { x: number; y: number; cols: number; rows: number; lit?: number[] }) {
  return (
    <g>
      {Array.from({ length: rows }, (_, row) =>
        Array.from({ length: cols }, (_, col) => {
          const i = row * cols + col;
          return (
            <rect
              key={i}
              x={x + col * 22}
              y={y + row * 30}
              width={12}
              height={16}
              rx={1.5}
              fill={lit.includes(i) ? GOLD : FAINT}
              opacity={lit.includes(i) ? 0.55 : 1}
            />
          );
        })
      )}
    </g>
  );
}

/**
 * The brand panel's background: a line drawing of a skyline and a frame going up under a tower crane, with the
 * logo's loop in the sky and its gold arc along the ground. Drawn here as plain SVG; it is decoration only, so screen
 * readers skip it.
 */
function ConstructionIllustration({ className }: { className?: string }) {
  // The drawing is on the page twice, so the gradient gets an id of its own (letters and digits only, for url()).
  const loop = `loop-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      viewBox="0 0 640 640"
      className={className}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={loop} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={PURPLE} />
          <stop offset="1" stopColor={BLUE} />
        </linearGradient>
      </defs>

      {/* The logo's infinity loop, faint in the sky */}
      <path
        d="M320 96 C372 40 500 40 500 96 C500 152 372 152 320 96 C268 40 140 40 140 96 C140 152 268 152 320 96 Z"
        stroke={`url(#${loop})`}
        strokeWidth={7}
        opacity={0.35}
      />

      {/* Skyline on the left: three towers, the middle one with the logo's horizontal bands */}
      <g stroke={LINE} strokeWidth={1.5}>
        <rect x={64} y={330} width={84} height={230} rx={3} />
        <rect x={156} y={262} width={96} height={298} rx={3} />
        <path d="M156 262 L204 236 L252 262" />
        <rect x={260} y={372} width={76} height={188} rx={3} />
      </g>
      <Windows x={78} y={348} cols={3} rows={7} lit={[4, 11, 15]} />
      <g stroke={FAINT} strokeWidth={6}>
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d={`M172 ${292 + i * 32} H236`} />
        ))}
      </g>
      <Windows x={272} y={390} cols={3} rows={5} lit={[1, 9]} />

      {/* The frame going up: columns and slabs, one bay still open */}
      <g stroke={LINE} strokeWidth={2}>
        <path d="M368 560 V404 M428 560 V404 M488 560 V404 M548 560 V452" />
        <path d="M360 404 H496 M360 452 H556 M360 506 H556" />
      </g>
      <g stroke={FAINT} strokeWidth={1.5}>
        <path d="M368 452 L428 404 M488 506 L548 452" />
      </g>

      {/* Tower crane: lattice mast, jib over the skyline, counter-jib with its weight, cab and the load on the hook */}
      <g stroke={LINE} strokeWidth={1.5}>
        <path d="M512 560 V176 M532 560 V176" />
        <path d="M512 176 L532 200 L512 224 L532 248 L512 272 L532 296 L512 320 L532 344 L512 368 L532 392 L512 416 L532 440 L512 464 L532 488 L512 512 L532 536 L512 560" />
        <path d="M200 176 H600 M200 160 H600" />
        <path d="M200 176 L216 160 L232 176 L248 160 L264 176 L280 160 L296 176 L312 160 L328 176 L344 160 L360 176 L376 160 L392 176 L408 160 L424 176 L440 160 L456 176 L472 160 L488 176 L504 160" />
        <path d="M522 160 V118 M522 118 L216 160 M522 118 L600 160" />
        <rect x={506} y={176} width={32} height={22} rx={2} />
      </g>
      <rect x={566} y={176} width={30} height={24} rx={2} fill={FAINT} stroke={LINE} strokeWidth={1.5} />
      <path d="M316 176 V262" stroke={LINE} strokeWidth={1} />
      <rect x={296} y={262} width={40} height={14} rx={2} fill={GOLD} opacity={0.65} />
      <circle cx={522} cy={118} r={4} fill={GOLD} />

      {/* Ground line, and the gold arc of the logo beneath it, ending in a dot */}
      <path d="M40 560 H600" stroke="rgb(255 255 255 / 0.4)" strokeWidth={2} />
      <path d="M48 584 Q320 548 596 584" stroke={GOLD} strokeWidth={2.5} opacity={0.85} />
      <circle cx={600} cy={585} r={5} fill={GOLD} />
    </svg>
  );
}

const points = [
  { key: 'sales', icon: BriefcaseBusinessIcon },
  { key: 'projects', icon: HardHatIcon },
  { key: 'finance', icon: ReceiptTextIcon }
] as const;

/**
 * The full-page brand background of the sign-in pages: the construction drawing under a deep violet to ink overlay
 * with a purple and a blue glow and a faint grid. Fixed, so it stays put while a tall card scrolls.
 */
export function AuthBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <ConstructionIllustration className="auth-brand-art absolute -bottom-10 end-[-14rem] w-[44rem] opacity-80 sm:end-[-8rem] lg:-bottom-6 lg:end-[2%] lg:w-[min(52vw,48rem)]" />
      <ConstructionIllustration className="absolute -start-40 -top-48 hidden w-[34rem] -scale-x-100 opacity-25 lg:block" />
      <div className="auth-brand-grid absolute inset-0" />
      <div className="auth-brand-overlay absolute inset-0" />
    </div>
  );
}

/** The card's letterhead header: the logo as designed, on deep violet, over the gold rule that ends in a dot. */
export function AuthCardHeader() {
  return (
    <div className="shrink-0 bg-brand-night px-8 pb-4 pt-5 short:pb-3 short:pt-3">
      <BrandLogo variant="stacked" className="mx-auto flex h-20 w-fit short:h-12" />
      <div className="auth-rule mt-4 short:mt-2.5" />
    </div>
  );
}

/** The tagline and the three value points, kept small under the card. */
export function AuthHighlights() {
  const { t } = useTranslation();
  return (
    <div className="mt-6 hidden shrink-0 text-center tall:block">
      <p className="text-sm font-medium text-white/90">{t('auth.brand.title')}</p>
      <ul className="mt-3 flex flex-wrap justify-center gap-2">
        {points.map(({ key, icon: Icon }) => (
          <li
            key={key}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-brand-fg-muted"
          >
            <Icon className="size-3.5 text-brand-gold" aria-hidden="true" />
            {t(`auth.brand.${key}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The footer line on the dark brand background. */
export function AuthFooter() {
  const { t } = useTranslation();
  return (
    <p className="shrink-0 text-center text-xs text-brand-fg-muted">
      {t('auth.brand.rights', { year: new Date().getFullYear(), name: APP_NAME })}
    </p>
  );
}
