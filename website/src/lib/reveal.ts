/**
 * Runs from <head>, once the page is parsed: every `data-reveal` element (see Reveal.tsx) gets an entrance animation,
 * held at its first frame (hidden) until the element scrolls into view, then played once. It uses the Web Animations
 * API, so it changes no attribute React renders (no hydration mismatch) and works before React has loaded.
 * Nothing happens without IntersectionObserver or Element.animate, or with reduced motion: the content just shows.
 *
 * A jump (the End key, a dragged scrollbar, a fast fling) can carry an element past the viewport between two frames,
 * so the observer never sees it. A short while after each scroll stops, anything still held that is above the bottom
 * of the viewport plays too, so no content stays hidden. The listener goes away once everything has played.
 */
export const revealScript = `document.addEventListener('DOMContentLoaded',function(){try{if(!window.IntersectionObserver||!Element.prototype.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;var held=[],timer;function show(el){var a=el.__reveal;if(!a)return;el.__reveal=null;io.unobserve(el);a.play()}function sweep(){var h=innerHeight;held=held.filter(function(el){if(!el.__reveal)return false;if(el.getBoundingClientRect().top<h){show(el);return false}return true});if(!held.length)removeEventListener('scroll',later)}function later(){clearTimeout(timer);timer=setTimeout(sweep,200)}var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)show(e.target)})},{rootMargin:'0px 0px -60px 0px'});document.querySelectorAll('[data-reveal]').forEach(function(el){var a=el.animate([{opacity:0,transform:'translateY(28px)'},{opacity:1,transform:'none'}],{duration:800,delay:(parseFloat(el.getAttribute('data-reveal'))||0)*1000,easing:'cubic-bezier(0.22,1,0.36,1)',fill:'backwards'});a.pause();el.__reveal=a;held.push(el);io.observe(el)});addEventListener('scroll',later,{passive:true})}catch(e){}})`;
