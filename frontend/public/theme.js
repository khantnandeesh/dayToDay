// Set the theme before the first paint. A separate file because the site's security policy blocks inline scripts.
(function () {
  const saved = localStorage.getItem('theme') || 'system';
  const dark = saved === 'dark' || (saved === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();

// Televisions keep the browser they were sold with. Give an old one what it is missing.
(function () {
  if (!window.CSS || !CSS.supports('color', 'oklch(0 0 0)')) {
    const styles = document.createElement('link');
    styles.rel = 'stylesheet';
    styles.href = '/old-browsers.css';
    document.head.append(styles);
  }
  const add = function (to, name, value) {
    if (!to[name]) Object.defineProperty(to, name, { value: value, writable: true, configurable: true });
  };
  const at = function (index) {
    const place = Math.trunc(index) || 0;
    return this[place < 0 ? this.length + place : place];
  };
  add(Array.prototype, 'at', at);
  add(String.prototype, 'at', at);
  add(Object.getPrototypeOf(Int8Array.prototype), 'at', at);
  add(Array.prototype, 'findLast', function (test, self) {
    for (let index = this.length - 1; index >= 0; index -= 1) if (test.call(self, this[index], index, this)) return this[index];
  });
  add(Object, 'hasOwn', function (thing, name) {
    return Object.prototype.hasOwnProperty.call(thing, name);
  });
})();
