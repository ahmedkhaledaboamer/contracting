'use client';

import { useRef, type ReactNode } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { cn } from '@/lib/cn';

/**
 * Moves its content a little slower than the page as it scrolls out of view, inside a frame that hides the edges.
 * Still for visitors who asked for reduced motion. With `fill`, the content (an <Image fill>) takes the whole frame.
 */
export function Parallax({
  children,
  className,
  distance = 56,
  fill
}: {
  children: ReactNode;
  className?: string;
  distance?: number;
  fill?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const still = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [0, distance]);
  return (
    <div ref={ref} className={cn('overflow-hidden', className)}>
      <motion.div
        style={still ? undefined : { y, scale: 1.14 }}
        className={cn('will-change-transform', fill && 'absolute inset-0')}
      >
        {children}
      </motion.div>
    </div>
  );
}
