'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from 'motion/react';
import { ArrowUp } from 'lucide-react';

/** A thin brand-coloured bar at the top of the window that fills as the page is read. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 26, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden
      className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-linear-to-r from-[#9333ea] via-[#2563eb] to-[#e9bc68] rtl:origin-right rtl:bg-linear-to-l"
      style={{ scaleX }}
    />
  );
}

/** Back to the top, with a ring that shows how far down the page the visitor is. Appears after the hero. */
export function BackToTop({ label }: { label: string }) {
  const { scrollY, scrollYProgress } = useScroll();
  const [shown, setShown] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => setShown(y > 700));
  const ring = useSpring(scrollYProgress, { stiffness: 160, damping: 28, restDelta: 0.001 });

  return (
    <AnimatePresence>
      {shown && (
        <motion.a
          href="#top"
          aria-label={label}
          title={label}
          initial={{ opacity: 0, y: 16, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.8 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="group glass fixed end-6 bottom-[5.5rem] z-40 grid size-12 place-items-center rounded-full bg-bg-elevated/85 text-fg shadow-[0_14px_34px_-14px_rgb(21_17_43/0.45)] sm:end-8 sm:bottom-24"
        >
          <svg viewBox="0 0 48 48" aria-hidden className="absolute inset-0 size-full -rotate-90">
            <circle cx="24" cy="24" r="22" fill="none" stroke="var(--line)" strokeWidth="2" />
            <motion.circle
              cx="24"
              cy="24"
              r="22"
              fill="none"
              stroke="url(#back-to-top-ring)"
              strokeWidth="2.5"
              strokeLinecap="round"
              style={{ pathLength: ring }}
            />
            <defs>
              <linearGradient id="back-to-top-ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#9333ea" />
                <stop offset="1" stopColor="#2563eb" />
              </linearGradient>
            </defs>
          </svg>
          <ArrowUp aria-hidden className="relative size-[18px] transition-transform duration-300 group-hover:-translate-y-0.5" />
        </motion.a>
      )}
    </AnimatePresence>
  );
}
