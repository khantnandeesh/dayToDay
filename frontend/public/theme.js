// Set the theme before the first paint. A separate file because the site's security policy blocks inline scripts.
(function () {
  const saved = localStorage.getItem('theme') || 'system';
  const dark = saved === 'dark' || (saved === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
