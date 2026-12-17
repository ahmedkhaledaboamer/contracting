'use client';

import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** A card surface with a soft light that follows the pointer. */
export function Spotlight({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('group/spot relative overflow-hidden', className)}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', `${e.clientX - box.left}px`);
        e.currentTarget.style.setProperty('--my', `${e.clientY - box.top}px`);
      }}
      {...rest}
    >
      <div
        aria-hidden
        className="spotlight pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/spot:opacity-100"
      />
      {children}
    </div>
  );
}
