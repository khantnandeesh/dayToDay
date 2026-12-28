import { readZip } from '@/lib/archives';
import { decodeText, extension } from '@/lib/file-source';

/** Readable text from formats browsers have no good way to draw. Returns { text }, { html } or { blob, name }. */
export async function readDocument(source) {
  const type = extension(source.name);
  if (type === 'rtf') return { text: rtfText(decodeText(new Uint8Array(await (await source.blob()).arrayBuffer()))) };
  const head = await source.read(0, 4);
  if (head[0] !== 0x50) return { text: await oldOfficeText(source) };

  const entries = await readZip(source);
  const find = (pattern) => entries.find((entry) => pattern.test(entry.path));
  const text = async (entry) => (await entry.open()).text();
  if (type === 'epub') return { html: await bookHtml(entries, text) };
  if (type === 'pages' || type === 'key') {
    const preview = find(/preview\.pdf$/i) || find(/^preview\.jpg$/i) || find(/preview.*\.jpg$/i);
    if (!preview) throw new Error('This file has no built-in preview.');
    return { blob: await preview.open(), name: preview.path.split('/').at(-1) };
  }
  const content = find(/^content\.xml$/);
  if (!content) throw new Error('This document could not be read.');
  return { text: openDocumentText(await text(content)) };
}

function openDocumentText(xml) {
  const root = new DOMParser().parseFromString(xml, 'application/xml');
  const lines = [];
  let slide = 0;
  const walk = (node) => {
    if (node.nodeName === 'draw:page') lines.push(`${slide++ ? '\n' : ''}Slide ${slide}`);
    if (node.nodeName === 'presentation:notes') return;
    if (node.nodeName === 'text:p' || node.nodeName === 'text:h') lines.push(node.textContent);
    else for (const child of node.children) walk(child);
  };
  walk(root.documentElement);
  return lines.join('\n');
}

async function bookHtml(entries, text) {
  const xml = (value) => new DOMParser().parseFromString(value, 'application/xml');
  const at = (path) => entries.find((entry) => entry.path === path);
  const opfPath = xml(await text(at('META-INF/container.xml'))).querySelector('rootfile').getAttribute('full-path');
  const opf = xml(await text(at(opfPath)));
  const items = new Map([...opf.querySelectorAll('manifest > item')].map((item) => [item.getAttribute('id'), item.getAttribute('href')]));
  const chapters = [];
  for (const step of opf.querySelectorAll('spine > itemref')) {
    const href = new URL(items.get(step.getAttribute('idref')), `book:///${opfPath}`).pathname.replace(/^\/+/, '');
    const entry = at(decodeURIComponent(href));
    if (!entry) continue;
    const page = new DOMParser().parseFromString(await text(entry), 'text/html');
    page.querySelectorAll('img, svg, script, style, link').forEach((node) => node.remove());
    chapters.push(page.body.innerHTML);
  }
  return `<meta charset="utf-8"><style>body{font:17px/1.65 Georgia,serif;max-width:40rem;margin:2rem auto;padding:0 1.25rem;color:#111}</style>${chapters.join('<hr>')}`;
}

function rtfText(source) {
  const hidden = /^\\(?:\*|fonttbl|colortbl|stylesheet|info|pict|header|footer|themedata|datastore|generator|listtable)/;
  let out = '';
  const stack = [];
  let skip = false;
  const token = /\\u(-?\d+) ?\??|\\'([\da-f]{2})|\\([a-z]+)(-?\d+)? ?|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
  for (const match of source.matchAll(token)) {
    const [, unicode, hex, word, , symbol, brace, plain] = match;
    if (brace === '{') {
      stack.push(skip);
      skip ||= hidden.test(source.slice(match.index + 1, match.index + 20));
    } else if (brace === '}') skip = stack.pop() || false;
    else if (skip) continue;
    else if (unicode) out += String.fromCharCode((Number(unicode) + 65536) % 65536);
    else if (hex) out += new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(hex, 16)));
    else if (word === 'par' || word === 'line') out += '\n';
    else if (word === 'tab' || word === 'cell') out += '\t';
    else if (word === 'row') out += '\n';
    else if (symbol && '\\{}'.includes(symbol)) out += symbol;
    else if (symbol === '~') out += ' ';
    else if (plain) out += plain;
  }
  return out.trim();
}

/** Word and PowerPoint files from before 2007. */
async function oldOfficeText(source) {
  const { CFB } = await import('@e965/xlsx');
  const file = CFB.read(new Uint8Array(await (await source.blob()).arrayBuffer()), { type: 'array' });
  const stream = (name) => {
    const entry = CFB.find(file, name);
    return entry && Uint8Array.from(entry.content);
  };
  const word = stream('WordDocument');
  const slides = stream('PowerPoint Document');
  if (word) return wordText(word, stream);
  if (slides) return slidesText(slides);
  throw new Error('This document could not be read. It may be protected with a password.');
}

const utf16 = new TextDecoder('utf-16le');
const cp1252 = new TextDecoder('windows-1252');

function wordText(doc, stream) {
  const view = new DataView(doc.buffer);
  const flags = view.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('This document is protected with a password.');
  const table = stream(flags & 0x0200 ? '1Table' : '0Table');
  const tableView = new DataView(table.buffer);
  let at = view.getUint32(0x01a2, true);
  while (table[at] === 1) at += 3 + tableView.getUint16(at + 1, true);
  const count = (tableView.getUint32(at + 1, true) - 4) / 12;
  const positions = at + 5;
  const pieces = positions + (count + 1) * 4;
  const length = view.getUint32(0x4c, true);
  let text = '';
  for (let index = 0; index < count && text.length < length; index += 1) {
    const chars = tableView.getUint32(positions + index * 4 + 4, true) - tableView.getUint32(positions + index * 4, true);
    const offset = tableView.getUint32(pieces + index * 8 + 2, true);
    const narrow = offset & 0x40000000;
    const start = narrow ? (offset & 0x3fffffff) / 2 : offset;
    text += narrow ? cp1252.decode(doc.subarray(start, start + chars)) : utf16.decode(doc.subarray(start, start + chars * 2));
  }
  /* eslint-disable no-control-regex */
  return text
    .slice(0, length)
    .replace(/\x13[^\x13-\x15]*\x14?/g, '')
    .replace(/\x07/g, '\t')
    .replace(/[\r\x0b\x0c]/g, '\n')
    .replace(/[\x00-\x08\x0e-\x1f]/g, '')
    .trim();
  /* eslint-enable no-control-regex */
}

function slidesText(data) {
  const view = new DataView(data.buffer);
  const found = new Set();
  const [MASTER, NOTES, WIDE_TEXT, TEXT] = [1016, 1008, 4000, 4008];
  const walk = (from, to) => {
    for (let at = from; at + 8 <= to; ) {
      const type = view.getUint16(at + 2, true);
      const start = at + 8;
      const end = Math.min(start + view.getUint32(at + 4, true), to);
      if (type === WIDE_TEXT || type === TEXT) {
        const text = (type === TEXT ? cp1252 : utf16).decode(data.subarray(start, end)).replace(/[\r\v]/g, '\n').trim();
        if (text && text !== '*') found.add(text);
      } else if ((data[at] & 0x0f) === 0x0f && type !== MASTER && type !== NOTES) walk(start, end);
      at = end;
    }
  };
  walk(0, data.length);
  return [...found].join('\n\n');
}
