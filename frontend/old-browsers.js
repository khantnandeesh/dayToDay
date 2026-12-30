import { transform } from 'lightningcss';

/** `@layer name { rules }` becomes just the rules. They are already in the right order. */
function flatten(css) {
  let flat = '';
  for (let at = 0; at < css.length;) {
    const layer = /@layer[^{;]*[{;]/y;
    layer.lastIndex = at;
    const found = css[at] === '@' && layer.exec(css);
    if (!found) flat += css[at++];
    else if (found[0].endsWith(';')) at += found[0].length;
    else {
      const start = at + found[0].length;
      let depth = 1;
      for (at = start; depth; at += 1) {
        if (css[at] === '"' || css[at] === "'") at = css.indexOf(css[at], at + 1);
        else if (css[at] === '{') depth += 1;
        else if (css[at] === '}') depth -= 1;
      }
      flat += flatten(css.slice(start, at - 1));
    }
  }
  return flat;
}

/**
 * Televisions keep the browser they were sold with, which may know neither cascade layers nor oklch colours. For those
 * there is a second stylesheet, made from the finished one. Only browsers that need it load it: see public/theme.js.
 */
export default function oldBrowsers() {
  return {
    name: 'old-browsers',
    enforce: 'post',
    apply: 'build',
    generateBundle(_, bundle) {
      const styles = Object.values(bundle).find(({ fileName }) => /index-[^/]*\.css$/.test(fileName));
      if (!styles) this.error('No stylesheet to make the one for old browsers from');
      const css = flatten(String(styles.source))
        // It comes before the usual one, so its colours have to count for more
        .replace(/(^|[},])(:root|\.dark)(?=[{,])/g, '$1$2$2')
        .replace(/(\d)[sd]vh\b/g, '$1vh')
        .replace(/([{;])translate:([^;}]*?(?:\([^)]*\))?) ([^;}]*)/g, '$1transform:translate($2,$3)')
        .replace(/([{;])(scale|rotate):([^;}]*)/g, '$1transform:$2($3)');
      const { code } = transform({ filename: 'old-browsers.css', code: new TextEncoder().encode(css), minify: true, targets: { chrome: 85 << 16 } });
      this.emitFile({ type: 'asset', fileName: 'old-browsers.css', source: code });
    },
  };
}
