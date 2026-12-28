import { BlobReader, BlobWriter, Reader, ZipReader, configure } from '@zip.js/zip.js';
import { blobSource, extension } from '@/lib/file-source';

configure({ useWebWorkers: false });

const MAX_ENTRY = 500 * 1024 * 1024;
export const PASSWORD = 'password';
const needsPassword = (message) => Object.assign(new Error(message), { code: PASSWORD });

/** Reads a zip in place: the list first, then only the bytes of the file that is opened. */
class SourceReader extends Reader {
  constructor(source) {
    super();
    this.source = source;
    this.size = source.size;
  }
  readUint8Array(offset, length) {
    return this.source.read(offset, offset + length);
  }
}

export async function readZip(source) {
  const reader = new ZipReader(source.url ? new SourceReader(source) : new BlobReader(await source.blob()));
  const entries = await reader.getEntries();
  return entries.filter((entry) => !entry.directory).map((entry) => ({
    path: entry.filename.replace(/\\/g, '/'),
    size: entry.uncompressedSize,
    async open(password) {
      if (entry.uncompressedSize > MAX_ENTRY) throw new Error('This file is too large to preview. Download the archive instead.');
      if (entry.encrypted && !password) throw needsPassword('');
      try {
        return await entry.getData(new BlobWriter(), { password });
      } catch (error) {
        throw entry.encrypted ? needsPassword('That password did not work.') : error;
      }
    },
  }));
}

/** gzip is a single compressed file, which is often a tar. */
async function gunzip(blob) {
  const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts);
    size += value.length;
    if (size > MAX_ENTRY) {
      reader.cancel();
      throw new Error('This archive is too large to preview. Download it instead.');
    }
    parts.push(value);
  }
}

async function readOther(source) {
  let blob = await source.blob();
  if (['gz', 'tgz'].includes(extension(source.name))) {
    blob = await gunzip(blob);
    const isTar = (await blob.slice(257, 262).text()) === 'ustar';
    if (!isTar) return [{ path: source.name.replace(/\.gz$/i, ''), size: blob.size, open: async () => blob }];
  }
  const [{ Archive }, { default: ArchiveWorker }] = await Promise.all([import('libarchive.js'), import('libarchive.js/dist/worker-bundle.js?worker')]);
  Archive.init({ getWorker: () => new ArchiveWorker() });
  const archive = await Archive.open(new File([blob], source.name));
  const locked = await archive.hasEncryptedData();
  const list = await archive.getFilesArray();
  return list.map(({ file, path }) => ({
    path: `${path}${file.name}`.replace(/^\.\//, ''),
    size: file.size,
    async open() {
      if (file.size > MAX_ENTRY) throw new Error('This file is too large to preview. Download the archive instead.');
      if (locked) throw new Error('Locked 7z and RAR archives cannot be opened here. Download it to use your password.');
      return file.extract();
    },
  }));
}

export async function readArchive(source) {
  const head = await source.read(0, 4);
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  return isZip ? readZip(source) : readOther(source);
}

/** Everything in one folder of an archive. */
export function listFolder(entries, folder) {
  const folders = new Map();
  const files = [];
  for (const entry of entries) {
    if (!entry.path.startsWith(folder)) continue;
    const [name, ...rest] = entry.path.slice(folder.length).split('/');
    if (!name) continue;
    if (rest.length) folders.set(name, (folders.get(name) || 0) + 1);
    else files.push({ ...entry, name });
  }
  const order = new Intl.Collator(undefined, { numeric: true }).compare;
  return {
    folders: [...folders].map(([name, count]) => ({ name, count })).sort((a, b) => order(a.name, b.name)),
    files: files.sort((a, b) => order(a.name, b.name)),
  };
}

export const entrySource = (entry, blob) => blobSource(entry.path.split('/').at(-1), blob);
