/**
 * A file the previews can read, wherever it is: in storage or inside an archive.
 * `read` fetches only part of it, `blob` all of it. Nothing is ever saved to the device.
 */
const MAX_IN_MEMORY = 500 * 1024 * 1024;

const unreachable = () => new Error('The file could not be read from storage. Try again, or download it.');

export function remoteSource({ name, size, mimeType: type = '' }, url) {
  let whole;
  const blob = () => {
    if (size > MAX_IN_MEMORY) return Promise.reject(new Error('This file is too large to preview. Download it instead.'));
    whole ||= fetch(url).then(
      (response) => (response.ok ? response.blob() : Promise.reject(unreachable())),
      () => Promise.reject(unreachable())
    );
    whole.catch(() => { whole = null; });
    return whole;
  };
  const read = async (start, end) => {
    const last = Math.min(end, size);
    if (start >= last) return new Uint8Array();
    if (!whole) {
      const part = await fetch(url, { headers: { Range: `bytes=${start}-${last - 1}` } }).catch(() => null);
      if (part?.status === 206) return new Uint8Array(await part.arrayBuffer());
      await part?.body?.cancel();
    }
    return new Uint8Array(await (await blob()).slice(start, last).arrayBuffer());
  };
  return { name, size, type, url, read, blob };
}

export const blobSource = (name, data) => ({
  name,
  size: data.size,
  type: '',
  read: async (start, end) => new Uint8Array(await data.slice(start, end).arrayBuffer()),
  blob: async () => data,
});

export const extension = (name = '') => (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase();

const KINDS = {
  image: 'png jpg jpeg jfif gif webp avif svg bmp ico apng',
  photo: 'heic heif tif tiff psd',
  video: 'mp4 m4v webm mov ogv mkv',
  audio: 'mp3 wav ogg oga m4a aac flac opus weba',
  pdf: 'pdf',
  word: 'docx docm dotx dotm',
  slides: 'pptx pptm ppsx ppsm potx potm',
  sheet: 'xlsx xlsm xlsb xls xltx xltm ods numbers csv tsv',
  reading: 'doc dot ppt pps pot odt ott odp otp rtf epub pages key',
  archive: 'zip jar apk aab ipa war xpi crx vsix whl cbz 7z rar cbr tar tgz gz tbz tbz2 bz2 txz xz cab iso cpio',
  font: 'ttf otf woff woff2',
  web: 'html htm xhtml',
};
const BY_EXTENSION = Object.fromEntries(Object.entries(KINDS).flatMap(([kind, list]) => list.split(' ').map((entry) => [entry, kind])));

const starts = (bytes, text) => [...text].every((char, index) => bytes[index] === char.charCodeAt(0));

/** The name decides first, then the type it was uploaded with. */
export function kindFromName(name, type = '') {
  const known = BY_EXTENSION[extension(name)];
  if (known) return known;
  if (/^(image|video|audio)\//.test(type)) return type.split('/')[0];
  if (type === 'application/pdf') return 'pdf';
  if (type === 'text/html') return 'web';
  if (type.startsWith('text/') || type === 'application/json') return 'text';
  return null;
}

/** Looks at the first bytes when the name and type say nothing. */
export async function detectKind(source) {
  const known = kindFromName(source.name, source.type);
  if (known) return known;
  const head = await source.read(0, 4096);
  if (starts(head, 'PK\x03\x04') || starts(head, '7z\xbc\xaf') || starts(head, 'Rar!') || starts(head, '\x1f\x8b')) return 'archive';
  if (starts(head, '%PDF')) return 'pdf';
  if (starts(head, '\x89PNG') || starts(head, '\xff\xd8\xff') || starts(head, 'GIF8')) return 'image';
  const utf16 = starts(head, '\xff\xfe') || starts(head, '\xfe\xff');
  return utf16 || !head.includes(0) ? 'text' : 'unknown';
}

export function decodeText(bytes) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}
