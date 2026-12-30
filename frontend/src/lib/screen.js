const TVS = /smart-?tv|smarttv|googletv|google tv|android tv|hbbtv|netcast|web0s|webos\.tv|bravia|\baft[a-z]{1,5}\b|crkey|appletv|apple tv|roku|viera|vidaa|aquos|philipstv|tv safari|tv bro|\bmitv|mibox|shield android tv/i;

/** A television, or a wall-sized screen that has neither a mouse nor a keyboard's pointer. */
export const isTv = (() => {
  if (typeof window === 'undefined') return false;
  if (TVS.test(navigator.userAgent) || window.tizen?.tvinputdevice || window.webOS?.platform?.tv) return true;
  return matchMedia('(min-width: 1800px) and (hover: none)').matches && !/ipad|iphone|android.*mobile/i.test(navigator.userAgent);
})();

/** A TV starts in the 3D house. Someone who left it for the normal site is not sent back in. */
export const visit = { entered: false };

/** The address inside a QR code of this site's own sign-in screen, or null for any other code. */
export function linkFrom(text) {
  try {
    const url = new URL(text);
    const code = url.searchParams.get('code');
    return url.origin === window.location.origin && url.pathname === '/link' && /^[\w-]{10,100}$/.test(code || '') ? `/link?code=${code}` : null;
  } catch {
    return null;
  }
}
