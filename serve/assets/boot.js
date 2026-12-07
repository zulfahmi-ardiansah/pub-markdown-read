/*
 * boot.js: runs in <head> before the first paint, so the page never flashes the wrong theme or size.
 * Applies, from localStorage:
 *   - the theme (stored choice, else the system setting),
 *   - the colours and reading size saved from the last config.json (mada.json) (see applyConfig in app.js),
 *   - the reader's text scale (Preferences > Text), if it is within the supported range.
 */
(function () {
  var root = document.documentElement;
  var stored = null;
  try { stored = localStorage.getItem('mdserve.theme'); } catch (e) {}
  var light = stored ? stored === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;
  root.classList.toggle('dark', !light);
  try {
    var c = JSON.parse(localStorage.getItem('mdserve.colors') || 'null');
    if (c) {
      root.style.setProperty('--accent-light', c.accentLight);
      root.style.setProperty('--accent-dark', c.accentDark);
      root.style.setProperty('--shell-light', c.shellLight);
      root.style.setProperty('--shell-dark', c.shellDark);
      if (c.contentBase) root.style.setProperty('--content-base', c.contentBase);
    }
    var scale = parseFloat(localStorage.getItem('mdserve.fontScale'));
    if (scale >= 0.875 && scale <= 1.375) root.style.setProperty('--ui-scale', scale);
  } catch (e) {}
})();
