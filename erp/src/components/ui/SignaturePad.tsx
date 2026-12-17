import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { EraserIcon } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * Draw-to-sign pad. Reports a PNG data URL after each stroke, or undefined once cleared.
 * The ink uses --color-ink on a white card, so the signature reads the same in light and dark themes.
 */
export function SignaturePad({
  label,
  onChange,
  className
}: {
  label: string;
  onChange: (data: string | undefined) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  const point = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * e.currentTarget.width) / r.width,
      ((e.clientY - r.top) * e.currentTarget.height) / r.height
    ] as const;
  };
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget.getContext('2d');
    if (!c) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    const [x, y] = point(e);
    c.beginPath();
    c.moveTo(x, y);
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget.getContext('2d');
    if (!drawing.current || !c) return;
    const [x, y] = point(e);
    c.lineWidth = 2.5;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-ink') || '#15112b';
    c.lineTo(x, y);
    c.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setHasInk(true);
    if (canvas.current) onChange(canvas.current.toDataURL('image/png'));
  };
  const clear = () => {
    const c = canvas.current?.getContext('2d');
    if (c && canvas.current) c.clearRect(0, 0, canvas.current.width, canvas.current.height);
    setHasInk(false);
    onChange(undefined);
  };

  return (
    <div className={cn('relative', className)}>
      <canvas
        ref={canvas}
        width={680}
        height={220}
        role="img"
        aria-label={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="h-36 w-full touch-none rounded-lg border border-line bg-white"
      />
      {!hasInk && (
        <span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-zinc-400">
          {t('signature.placeholder')}
        </span>
      )}
      <button
        type="button"
        onClick={clear}
        disabled={!hasInk}
        className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-200 disabled:opacity-40"
      >
        <EraserIcon className="size-3.5" aria-hidden />
        {t('signature.clear')}
      </button>
    </div>
  );
}
