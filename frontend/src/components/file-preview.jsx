import { Suspense, lazy } from 'react';
import { Download, FileQuestion } from 'lucide-react';
import { EmptyState } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

const PdfView = lazy(() => import('@/components/pdf-view'));

export function FilePreview({ file, url, downloadUrl }) {
  const { mimeType = '', name } = file;
  if (!url) return <Spinner className="m-auto size-5" />;
  if (mimeType.startsWith('image/')) return <img src={url} alt={name} className="m-auto max-h-full max-w-full object-contain" />;
  if (mimeType.startsWith('video/')) return <video src={url} controls className="m-auto max-h-full max-w-full" />;
  if (mimeType.startsWith('audio/')) return <audio src={url} controls className="m-auto w-full max-w-md" />;
  if (mimeType === 'application/pdf') {
    return (
      <Suspense fallback={<Spinner className="m-auto size-5" />}>
        <PdfView url={url} />
      </Suspense>
    );
  }
  // Fully sandboxed: a shared text or HTML file can show itself but never run anything.
  if (mimeType.startsWith('text/') || mimeType === 'application/json') {
    return <iframe src={url} title={name} sandbox="" className="size-full rounded-md border bg-white" />;
  }
  return (
    <EmptyState icon={FileQuestion} title="No preview for this type" className="m-auto border-0">
      {downloadUrl && <Button asChild><a href={downloadUrl}><Download /> Download</a></Button>}
    </EmptyState>
  );
}
