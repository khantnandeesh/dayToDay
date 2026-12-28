import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Document, Page, pdfjs } from 'react-pdf';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const options = { isEvalSupported: false };

export default function PdfView({ file }) {
  const frame = useRef(null);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.min(entry.contentRect.width, 900)));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="flex items-center justify-center gap-1 pb-2 text-sm text-muted-foreground">
        <Button variant="ghost" size="icon-sm" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.25)}><ZoomOut /></Button>
        <span className="w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button variant="ghost" size="icon-sm" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.25)}><ZoomIn /></Button>
        {pages > 0 && <span className="ml-2">{pages} {pages === 1 ? 'page' : 'pages'}</span>}
      </div>
      <div ref={frame} className="min-h-0 flex-1 overflow-auto">
        <Document file={file} options={options} onLoadSuccess={({ numPages }) => setPages(numPages)} loading={<Spinner className="m-auto size-5" />} error={<p className="text-center text-sm text-muted-foreground">This PDF could not be opened.</p>}>
          <div className="mx-auto grid w-fit gap-3">
            {width > 0 && Array.from({ length: pages }, (_, index) => <LazyPage key={index} number={index + 1} width={width * zoom} />)}
          </div>
        </Document>
      </div>
    </div>
  );
}

/** Draw a page only when it is near the screen, so long documents stay light. */
function LazyPage({ number, width }) {
  const holder = useRef(null);
  const [seen, setSeen] = useState(number < 3);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: '800px' });
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={holder} className="overflow-hidden rounded-md border bg-white" style={{ width, minHeight: seen ? undefined : width * 1.3 }}>
      {seen && <Page pageNumber={number} width={width} loading={null} />}
    </div>
  );
}
