/** Set in sessionStorage once the intro has played, so it plays on the first visit of a session only. */
export const introKey = 'apx-intro';

/**
 * Runs in <head> before the first paint: turns the preloader on (the `is-loading` class on <html>) for a first visit,
 * unless the visitor asked for reduced motion. If the page's script never runs, the class goes after 9 seconds anyway,
 * so the page can never stay hidden behind the preloader.
 */
export const introScript = `try{var d=document.documentElement;if(!sessionStorage.getItem('${introKey}')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){d.classList.add('is-loading');setTimeout(function(){d.classList.remove('is-loading')},9000)}}catch(e){}`;
