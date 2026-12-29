import { readZip } from '@/lib/archives';
import { decodeText, extension, kindFromName, remoteSource } from '@/lib/file-source';

/**
 * A small picture of what is inside a file: the photo, a frame of the video, the first page.
 * Made in the browser and never stored. Formats that allow it are only partly downloaded.
 */
const WHOLE = 8 * 1024 * 1024; // the most to download for one cover
const [WIDTH, HEIGHT] = [384, 512];

export async function makeCover(file, url) {
  const source = remoteSource(file, url);
  const make = MAKERS[kindFromName(file.name, file.mimeType)];
  return make ? make(source) : null;
}

const small = (source) => {
  if (source.size > WHOLE) throw new Error('Too large for a cover');
  return source.blob();
};

function shrink(picture, width, height) {
  const scale = Math.min(1, 512 / Math.min(width, height));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function fromBlob(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return shrink(image, image.naturalWidth || 512, image.naturalHeight || 512);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const image = async (source) => {
  const blob = await small(source);
  return fromBlob(extension(source.name) === 'svg' ? new Blob([blob], { type: 'image/svg+xml' }) : blob);
};

async function photo(source) {
  await small(source);
  const { toPng } = await import('@/lib/photo');
  return fromBlob(await toPng(source));
}

/** Browsers fetch only the part of a video they need for one frame. */
async function video(source) {
  const player = document.createElement('video');
  Object.assign(player, { crossOrigin: 'anonymous', muted: true, playsInline: true, preload: 'auto' });
  const wait = (name) =>
    new Promise((resolve, reject) => {
      const limit = setTimeout(() => reject(new Error('The video took too long')), 10000);
      const end = (run) => () => {
        clearTimeout(limit);
        run();
      };
      player.addEventListener(name, end(resolve), { once: true });
      player.addEventListener('error', end(() => reject(new Error('This video cannot be shown'))), { once: true });
    });
  try {
    const loaded = wait('loadeddata');
    player.src = source.url;
    await loaded;
    const moved = wait('seeked');
    player.currentTime = Math.min(1, (player.duration || 0) / 3);
    await moved;
    return shrink(player, player.videoWidth, player.videoHeight);
  } finally {
    player.removeAttribute('src');
    player.load();
  }
}

async function pdf(source) {
  const { pdfjs } = await import('@/lib/pdfjs');
  const from = source.url ? { url: source.url } : { data: new Uint8Array(await (await small(source)).arrayBuffer()) };
  const task = pdfjs.getDocument({ ...from, isEvalSupported: false, disableAutoFetch: true, disableStream: true });
  try {
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [Math.round(viewport.width), Math.round(viewport.height)];
    await page.render({ canvas, viewport }).promise;
    return canvas;
  } finally {
    task.destroy();
  }
}

function sheetOfPaper(paint) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDTH, HEIGHT];
  const context = canvas.getContext('2d');
  context.fillStyle = '#fffdf8';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#25272c';
  context.textBaseline = 'top';
  paint(context);
  return canvas;
}

/** The first lines, set like a page: the opening line large, the rest as body text. */
function page(text, { mono = false } = {}) {
  const lines = text.slice(0, 3000).split('\n').map((line) => line.replace(/\t/g, '  ').trimEnd()).filter((line) => mono || line.trim());
  if (!lines.some((line) => line.trim())) return null;
  return sheetOfPaper((context) => {
    const [left, room] = [30, WIDTH - 60];
    let y = 32;
    lines.forEach((line, index) => {
      const title = !mono && index === 0 && line.length < 90;
      const size = title ? 28 : 17;
      context.font = mono ? `${size}px ui-monospace, monospace` : `${title ? 650 : 400} ${size}px "Geist Variable", system-ui, sans-serif`;
      let row = '';
      for (const word of [...line.split(' '), null]) {
        const longer = row ? `${row} ${word}` : word;
        if (word !== null && (!row || context.measureText(longer).width <= room)) {
          row = longer;
          continue;
        }
        if (y < HEIGHT - 30) context.fillText(row || '', left, y, room);
        y += size * 1.42;
        row = word;
      }
      y += mono ? 0 : 8;
    });
  });
}

const text = async (source) => page(decodeText(await source.read(0, 4096)), { mono: true });

const web = async (source) => {
  const html = new DOMParser().parseFromString(decodeText(await source.read(0, 65536)), 'text/html');
  html.querySelectorAll('script, style').forEach((node) => node.remove());
  return page(html.body.innerText || html.body.textContent.replace(/[ \t]+/g, ' '));
};

/** Paragraphs of a Word or PowerPoint part, in order. */
async function paragraphs(entry, space) {
  const xml = new DOMParser().parseFromString(await (await entry.open()).text(), 'application/xml');
  return [...xml.getElementsByTagName(`${space}:p`)].slice(0, 60).map((node) => [...node.getElementsByTagName(`${space}:t`)].map((part) => part.textContent).join('')).join('\n');
}

async function office(source, part, space) {
  if (source.size > WHOLE * 4) return null;
  const entries = await readZip(source);
  const saved = entries.find((entry) => /^docProps\/thumbnail\.(jpe?g|png)$/i.test(entry.path));
  if (saved) return fromBlob(await saved.open());
  const entry = entries.find((candidate) => candidate.path === part);
  return entry ? page(await paragraphs(entry, space)) : null;
}

async function reading(source) {
  if (source.size > WHOLE) return null;
  const { readDocument } = await import('@/lib/document-text');
  const found = await readDocument(source);
  if (found.blob) return found.name.endsWith('.pdf') ? pdf({ size: found.blob.size, blob: async () => found.blob }) : fromBlob(found.blob);
  if (found.text) return page(found.text);
  const html = new DOMParser().parseFromString(found.html, 'text/html');
  html.querySelectorAll('style').forEach((node) => node.remove());
  return page([...html.querySelectorAll('h1, h2, h3, p')].slice(0, 40).map((node) => node.textContent.trim()).join('\n') || html.body.textContent);
}

async function sheet(source) {
  const { read, utils } = await import('@e965/xlsx');
  const options = { dense: true, sheetRows: 18 };
  const plain = ['csv', 'tsv'].includes(extension(source.name));
  const book = plain ? read(decodeText(await source.read(0, 16384)), { ...options, type: 'string', raw: true }) : read(new Uint8Array(await (await small(source)).arrayBuffer()), { ...options, type: 'array' });
  const rows = utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, raw: false, defval: '' });
  if (!rows.length) return null;
  return sheetOfPaper((context) => {
    const columns = Math.min(4, Math.max(...rows.map((row) => row.length)));
    const [across, down] = [WIDTH / columns, 32];
    context.fillStyle = '#dcebdf';
    context.fillRect(0, 0, WIDTH, down);
    for (let row = 0; row * down < HEIGHT; row += 1) {
      context.fillStyle = '#c9cfca';
      context.fillRect(0, (row + 1) * down, WIDTH, 1);
      context.fillStyle = '#25272c';
      context.font = `${row ? 400 : 650} 16px "Geist Variable", system-ui, sans-serif`;
      for (let column = 0; column < columns; column += 1) {
        context.save();
        context.beginPath();
        context.rect(column * across, row * down, across - 6, down);
        context.clip();
        context.fillText(rows[row]?.[column] ?? '', column * across + 8, row * down + 8);
        context.restore();
      }
    }
    context.fillStyle = '#c9cfca';
    for (let column = 1; column < columns; column += 1) context.fillRect(column * across, 0, 1, HEIGHT);
  });
}

const MAKERS = {
  image, photo, video, pdf, text, web, reading, sheet,
  word: (source) => office(source, 'word/document.xml', 'w'),
  slides: (source) => office(source, 'ppt/slides/slide1.xml', 'a'),
};
