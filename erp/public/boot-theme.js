// Sets the splash colours before anything is drawn. A file of its own so the site needs no inline script (CSP).
try {
  var ui = JSON.parse(localStorage.getItem('hh.ui') || '{}');
  var light = ui.theme === 'light' || (ui.theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  if (light) document.documentElement.setAttribute('data-boot-theme', 'light');
} catch {
  // No storage (a private window, say): the dark splash stays.
}
