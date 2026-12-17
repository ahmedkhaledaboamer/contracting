'use client';

import { useEffect } from 'react';
import Lenis from 'lenis';

/**
 * Smooth, eased scrolling for the mouse wheel and trackpad (Lenis), and smooth jumps for the page's own links
 * (#about, #contact…), which land below the fixed header thanks to the sections' scroll-margin. Touch screens keep
 * their native scrolling, and nothing changes for visitors who asked for reduced motion.
 */
export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({
      lerp: 0.085,
      wheelMultiplier: 1,
      autoRaf: true,
      // Nested scrollers (dialogs, the portal preview) scroll on their own; so does anything marked data-lenis-prevent.
      allowNestedScroll: true
    });

    // Paused while the preloader is on screen.
    const html = document.documentElement;
    const sync = () => (html.classList.contains('is-loading') ? lenis.stop() : lenis.start());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });

    // Links to a section of this page glide there instead of jumping.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.('a[href^="#"]');
      const hash = link?.getAttribute('href');
      if (!hash || hash === '#') return;
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (!target) return;
      e.preventDefault();
      lenis.scrollTo(target, { duration: 1.3, easing: (t) => 1 - Math.pow(1 - t, 4) });
      history.pushState(null, '', hash);
      // Keep keyboard focus with the skip link's target, as the browser's own jump would.
      if (target.hasAttribute('tabindex')) target.focus({ preventScroll: true });
    };
    document.addEventListener('click', onClick);

    return () => {
      document.removeEventListener('click', onClick);
      observer.disconnect();
      lenis.destroy();
    };
  }, []);

  return null;
}
