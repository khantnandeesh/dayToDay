import { Download } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { AuthLayout } from '@/components/auth-layout';
import { FilePreview } from '@/components/file-preview';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { useResource } from '@/hooks/use-resource';
import { bytes } from '@/lib/format';

export default function SharedFile() {
  const { token } = useParams();
  const { data, error } = useResource(`/drive/public/${encodeURIComponent(token)}`);
  if (error) return <AuthLayout title="This link does not work" description={error.message} />;

  return (
    <div className="flex h-svh flex-col">
      <header className="flex items-center gap-4 border-b px-4 py-3">
        <Logo className="max-sm:hidden" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-medium">{data?.name}</h1>
          <p className="text-xs text-muted-foreground">{data && bytes(data.size)}</p>
        </div>
        {data && <Button size="sm" asChild><a href={data.downloadUrl}><Download /> Download</a></Button>}
      </header>
      <main className="flex min-h-0 flex-1 bg-muted/40 p-4"><FilePreview file={data || {}} url={data?.url} downloadUrl={data?.downloadUrl} /></main>
    </div>
  );
}
