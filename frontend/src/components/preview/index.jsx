import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Download, FileQuestion } from 'lucide-react';
import { EmptyState } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useLoad } from '@/hooks/use-load';
import { decodeText, detectKind, extension, remoteSource } from '@/lib/file-source';

const PdfView = lazy(() => import('./pdf'));
const Word = lazy(() => import('./office').then((module) => ({ default: module.Word })));
const Slides = lazy(() => import('./office').then((module) => ({ default: module.Slides })));
const Sheet = lazy(() => import('./sheet'));
const Archive = lazy(() => import('./archive'));

export function FilePreview({ file, url, downloadUrl }) {
  const source = useMemo(() => url && remoteSource(file, url), [file, url]);
  if (!source) return <Busy />;
  return <Preview source={source} download={downloadUrl && <Button asChild><a href={downloadUrl}><Download /> Download</a></Button>} />;
}

export const Busy = () => <Spinner className="m-auto size-5" />;

const VIEWS = {
  image: Media, video: Media, audio: Media, photo: Photo, pdf: Pdf, word: Word, slides: Slides,
  sheet: Sheet, reading: Reading, archive: Archive, font: Font, web: Web, text: Text,
};

/** Shows any file. Archives use this again for what is inside them. */
export function Preview({ source, download }) {
  const { data: kind, error } = useLoad(() => detectKind(source), source);
  const [problem, setProblem] = useState(null);
  if (error || problem) {
    return <EmptyState icon={FileQuestion} title="No preview" description={(error || problem).message} className="m-auto border-0">{download}</EmptyState>;
  }
  if (!kind) return <Busy />;
  const View = VIEWS[kind];
  if (!View) return <EmptyState icon={FileQuestion} title="No preview for this type" className="m-auto border-0">{download}</EmptyState>;
  return (
    <Suspense fallback={<Busy />}>
      <View source={source} kind={kind} onError={setProblem} />
    </Suspense>
  );
}

const TYPES = { svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', mkv: 'video/webm', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg' };

/** An address for the file: its own, or a temporary one in memory. */
function useUrl(source, onError, convert) {
  const { data: url, error } = useLoad(
    async () => {
      if (!convert && source.url) return source.url;
      return URL.createObjectURL(convert ? await convert(source) : new Blob([await source.blob()], { type: TYPES[extension(source.name)] || '' }));
    },
    source
  );
  useEffect(() => () => { if (url?.startsWith('blob:')) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => {
    if (error) onError(error);
  }, [error, onError]);
  return url;
}

function Media({ source, kind, onError }) {
  const url = useUrl(source, onError);
  if (!url) return <Busy />;
  const failed = () => onError(new Error('Your browser cannot open this format.'));
  if (kind === 'video') return <video src={url} controls onError={failed} className="m-auto max-h-full max-w-full" />;
  if (kind === 'audio') return <audio src={url} controls onError={failed} className="m-auto w-full max-w-md" />;
  return <img src={url} alt={source.name} onError={failed} className="m-auto max-h-full max-w-full object-contain" />;
}

function Photo({ source, onError }) {
  const url = useUrl(source, onError, toPng);
  return url ? <img src={url} alt={source.name} className="m-auto max-h-full max-w-full object-contain" /> : <Busy />;
}

/** iPhone photos, TIFF scans and Photoshop files, turned into something a browser can show. */
async function toPng(source) {
  const blob = await source.blob();
  const type = extension(source.name);
  if (type.startsWith('hei')) {
    const { heicTo } = await import('heic-to/csp');
    return heicTo({ blob, type: 'image/jpeg', quality: 0.9 });
  }
  const buffer = await blob.arrayBuffer();
  let canvas = document.createElement('canvas');
  if (type === 'psd') {
    const { readPsd } = await import('ag-psd');
    canvas = readPsd(buffer, { skipLayerImageData: true, skipThumbnail: true }).canvas;
    if (!canvas) throw new Error('This Photoshop file was saved without a preview image.');
  } else {
    const { default: UTIF } = await import('utif2');
    const [page] = UTIF.decode(buffer);
    UTIF.decodeImage(buffer, page);
    canvas.width = page.width;
    canvas.height = page.height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(page)), page.width, page.height), 0, 0);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('This image could not be opened.'))));
  });
}

function Pdf({ source, onError }) {
  const { data, error } = useLoad(async () => source.url || source.blob(), source);
  useEffect(() => {
    if (error) onError(error);
  }, [error, onError]);
  return data ? <PdfView file={data} /> : <Busy />;
}

const TEXT_LIMIT = 1024 * 1024;

function Text({ source, onError }) {
  const { data, error } = useLoad(async () => decodeText(await source.read(0, TEXT_LIMIT)), source);
  useEffect(() => {
    if (error) onError(error);
  }, [error, onError]);
  if (data === undefined) return <Busy />;
  return <Plain text={data} note={source.size > TEXT_LIMIT && 'Showing the first 1 MB.'} />;
}

const Plain = ({ text, note }) => (
  <div className="flex size-full min-w-0 flex-col gap-2">
    {note && <p className="text-xs text-muted-foreground">{note}</p>}
    <pre className="min-h-0 flex-1 overflow-auto rounded-md border bg-background p-4 font-mono text-xs/relaxed break-words whitespace-pre-wrap">{text || 'This file is empty.'}</pre>
  </div>
);

// Fully sandboxed: a page can show itself but never run anything.
const Sandboxed = ({ html, title }) => <iframe srcDoc={html} title={title} sandbox="" className="size-full rounded-md border bg-white" />;

function Web({ source, onError }) {
  const { data, error } = useLoad(async () => decodeText(await source.read(0, 5 * TEXT_LIMIT)), source);
  useEffect(() => {
    if (error) onError(error);
  }, [error, onError]);
  return data === undefined ? <Busy /> : <Sandboxed html={data} title={source.name} />;
}

function Reading({ source, onError }) {
  const { data, error } = useLoad(async () => {
    const { readDocument } = await import('@/lib/document-text');
    const { blobSource } = await import('@/lib/file-source');
    const result = await readDocument(source);
    return result.blob ? { inner: blobSource(result.name, result.blob) } : result;
  }, source);
  useEffect(() => {
    if (error) onError(error);
  }, [error, onError]);
  if (!data) return <Busy />;
  if (data.inner) return <Preview source={data.inner} />;
  if (data.html) return <Sandboxed html={data.html} title={source.name} />;
  return <Plain text={data.text} note="Text only. Download the file to see its layout." />;
}

function Font({ source, onError }) {
  const { data, error } = useLoad(async () => {
    const face = new FontFace(`preview-${crypto.randomUUID()}`, await (await source.blob()).arrayBuffer());
    await face.load();
    document.fonts.add(face);
    return face;
  }, source);
  useEffect(() => () => { if (data) document.fonts.delete(data); }, [data]);
  useEffect(() => {
    if (error) onError(new Error('This font could not be opened.'));
  }, [error, onError]);
  if (!data) return <Busy />;
  return (
    <div className="m-auto grid max-w-2xl gap-4 text-center break-words" style={{ fontFamily: data.family }}>
      <p className="text-5xl">The quick brown fox jumps over the lazy dog</p>
      <p className="text-2xl">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 &amp;@?!%</p>
    </div>
  );
}
