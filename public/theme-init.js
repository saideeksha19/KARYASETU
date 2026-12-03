/* Applies the persisted or preferred colour scheme before first paint.
   Kept as an external file so production can serve a strict script-src 'self' CSP. */
(function () {
  try {
    var stored = localStorage.getItem('karyasetu-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = stored === 'dark' || stored === 'light' ? stored : prefersDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  } catch (error) {
    document.documentElement.dataset.theme = 'light';
  }
})();
