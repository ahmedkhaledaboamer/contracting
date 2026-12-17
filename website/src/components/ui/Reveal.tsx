import type { HTMLAttributes } from 'react';

type Tag = 'div' | 'li' | 'article';

/**
 * Fades and slides its content in the first time it scrolls into view; `as="li"` keeps lists valid.
 *
 * A plain element, rendered on the server and never hydrated: `data-reveal` holds the delay in seconds, and
 * `revealScript` (src/lib/reveal.ts) plays the entrance with the browser's own animation engine, without waiting
 * for React. Without JavaScript, or for visitors who asked for reduced motion, the content simply shows.
 */
export function Reveal({
  as: Element = 'div',
  delay = 0,
  children,
  ...rest
}: { as?: Tag; delay?: number } & HTMLAttributes<HTMLElement>) {
  return (
    <Element data-reveal={delay} {...rest}>
      {children}
    </Element>
  );
}
