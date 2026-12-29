import { Fragment, useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Download, File, FileText, Film, Folder, FolderInput, FolderPlus, HardDrive, Image, Link2, MoreHorizontal, Music, Pencil, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CopyButton } from '@/components/copy-button';
import { FilePreview } from '@/components/preview';
import { EmptyState, LoadError, LoadingRows, Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDialogs } from '@/context/dialogs';
import { useResource } from '@/hooks/use-resource';
import { api, query } from '@/lib/api';
import { ago, bytes, day } from '@/lib/format';

const iconFor = (type = '') =>
  type.startsWith('image/') ? Image : type.startsWith('video/') ? Film : type.startsWith('audio/') ? Music : type.startsWith('text/') || type.includes('pdf') ? FileText : File;

/** Send bytes straight to storage. XMLHttpRequest because fetch cannot report upload progress. */
function put(url, file, mimeType, signal, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    request.setRequestHeader('Content-Type', mimeType);
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    request.onload = () => (request.status < 300 ? resolve() : reject(new Error('Storage refused the upload.')));
    request.onerror = () => reject(new Error('The upload was interrupted.'));
    request.onabort = () => reject(new Error('Cancelled'));
    signal.addEventListener('abort', () => request.abort());
    request.send(file);
  });
}

function useUploads(folderId, onSaved) {
  const [uploads, setUploads] = useState([]);
  const active = uploads.some((upload) => upload.status === 'uploading');

  useEffect(() => {
    if (!active) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);

  const update = (id, change) => setUploads((current) => current.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)));

  const add = async (files) => {
    const batch = files.map((file) => ({ id: crypto.randomUUID(), file, name: file.name, progress: 0, status: 'uploading', controller: new AbortController() }));
    setUploads((current) => [...batch, ...current.filter((entry) => entry.status !== 'done')]);
    const queue = [...batch];
    const worker = async () => {
      for (let entry = queue.shift(); entry; entry = queue.shift()) {
        const { id, file, controller } = entry;
        try {
          if (controller.signal.aborted) throw new Error('Cancelled');
          const { key, url, mimeType } = await api.post('/drive/uploads', { name: file.name, size: file.size, mimeType: file.type || 'application/octet-stream', folderId });
          await put(url, file, mimeType, controller.signal, (progress) => update(id, { progress: progress * 100 }));
          await api.post('/drive/uploads/finish', { key, name: file.name, folderId });
          update(id, { status: 'done', progress: 100 });
          onSaved();
          setTimeout(() => setUploads((current) => current.filter((other) => other.id !== id)), 4000);
        } catch (error) {
          update(id, { status: 'failed', error: error.message });
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };
  const dismiss = (entry) => {
    entry.controller.abort();
    setUploads((current) => current.filter((other) => other.id !== entry.id));
  };
  return { uploads, add, dismiss };
}

export default function Drive() {
  const [params, setParams] = useSearchParams();
  const folder = params.get('folder');
  const trash = params.has('trash');
  const [search, setSearch] = useState('');
  const [searched, setSearched] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearched(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, error, loading, reload } = useResource(`/drive?${query({ folder: trash ? null : folder, trash: trash ? 'true' : null, q: trash ? null : searched })}`);
  const [preview, setPreview] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [moving, setMoving] = useState(null);
  const { ask } = useDialogs();
  const { uploads, add, dismiss } = useUploads(folder, reload);

  const goTo = (id) => {
    setSearch('');
    setSearched('');
    setParams(id ? { folder: id } : {});
  };

  const { getRootProps, getInputProps, isDragActive, open: pickFiles } = useDropzone({ onDrop: add, noClick: true, noKeyboard: true, disabled: trash });

  const act = async (work, message) => {
    try {
      await work();
      if (message) toast.success(message);
      reload();
    } catch (problem) {
      toast.error(problem.message);
    }
  };
  const target = (item) => ({ id: item.id, type: item.mimeType === undefined ? 'folder' : 'file' });
  const actions = {
    open: (item) => (target(item).type === 'folder' ? !trash && goTo(item.id) : setPreview(item)),
    download: async (item) => {
      try {
        window.location.assign((await api.get(`/drive/files/${item.id}/url?download=true`)).url);
      } catch (problem) {
        toast.error(problem.message);
      }
    },
    share: setSharing,
    move: setMoving,
    rename: (item) =>
      ask({ title: `Rename ${target(item).type}`, label: 'Name', value: item.name, action: 'Rename', onSubmit: async (name) => { await api.post('/drive/rename', { ...target(item), name }); reload(); } }),
    trash: (item) => act(() => api.post('/drive/trash', target(item)), 'Moved to trash'),
    restore: (item) => act(() => api.post('/drive/restore', target(item)), 'Restored'),
    destroy: (item) =>
      ask({
        title: `Delete “${item.name}” forever?`,
        description: target(item).type === 'folder' ? 'Everything inside it is deleted too. This cannot be undone.' : 'This cannot be undone.',
        action: 'Delete forever',
        destructive: true,
        onSubmit: async () => { await api.post('/drive/destroy', target(item)); reload(); },
      }),
  };
  const newFolder = () =>
    ask({ title: 'New folder', label: 'Name', action: 'Create', onSubmit: async (name) => { await api.post('/drive/folders', { name, parentId: folder }); reload(); } });

  const rows = data ? [...data.folders, ...data.files] : [];

  return (
    <div {...getRootProps({ className: 'relative flex flex-1 flex-col' })}>
      <input {...getInputProps()} />
      <Page
        title={trash ? 'Trash' : 'Drive'}
        description={data && `${bytes(data.usage)} of ${bytes(data.quota)} used`}
        actions={
          trash ? (
            <Button variant="outline" onClick={() => goTo(null)}><ArrowLeft /> Back to Drive</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => { setSearch(''); setSearched(''); setParams({ trash: '1' }); }}><Trash2 /> Trash</Button>
              <Button variant="outline" onClick={newFolder}><FolderPlus /> Folder</Button>
              <Button onClick={pickFiles}><Upload /> Upload</Button>
            </>
          )
        }
      >
        {!trash && (
          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label="Folders" className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5 text-sm">
              {[{ id: null, name: 'All files' }, ...(data?.path || [])].map((step, index, all) => (
                <Fragment key={step.id || 'root'}>
                  {index > 0 && <ChevronRight className="size-4 text-muted-foreground" />}
                  <Button variant="ghost" size="sm" aria-current={index === all.length - 1 ? 'page' : undefined} className="max-w-48 px-2 text-muted-foreground last-of-type:text-foreground" onClick={() => goTo(step.id)}>
                    <span className="truncate">{step.name}</span>
                  </Button>
                </Fragment>
              ))}
            </nav>
            <InputGroup className="w-full sm:w-60">
              <InputGroupAddon><Search /></InputGroupAddon>
              <InputGroupInput type="search" aria-label="Search files" placeholder="Search all files" value={search} onChange={(e) => setSearch(e.target.value)} />
            </InputGroup>
          </div>
        )}

        {error ? (
          <LoadError error={error} retry={folder ? () => goTo(null) : reload} />
        ) : !data ? (
          <LoadingRows />
        ) : rows.length ? (
          <FileTable rows={rows} trash={trash} actions={actions} dim={loading} />
        ) : trash ? (
          <EmptyState icon={Trash2} title="The trash is empty" />
        ) : searched ? (
          <EmptyState icon={Search} title="No matches" />
        ) : (
          <EmptyState icon={HardDrive} title="No files here" description="Drop files anywhere on this page, or choose them.">
            <Button variant="outline" onClick={pickFiles}><Upload /> Choose files</Button>
          </EmptyState>
        )}
      </Page>

      {isDragActive && (
        <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-xl border-2 border-dashed border-foreground/40 bg-background/90">
          <p className="flex items-center gap-2 font-medium"><Upload className="size-5" /> Drop to upload</p>
        </div>
      )}
      <Uploads uploads={uploads} dismiss={dismiss} />

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        {preview && <Preview key={preview.id} file={preview} />}
      </Dialog>
      <Dialog open={Boolean(sharing)} onOpenChange={(open) => !open && setSharing(null)}>
        {sharing && <Share key={sharing.id} file={sharing} onChange={reload} />}
      </Dialog>
      <Dialog open={Boolean(moving)} onOpenChange={(open) => !open && setMoving(null)}>
        {moving && <Move key={moving.id} item={{ ...target(moving), name: moving.name }} close={() => { setMoving(null); reload(); }} />}
      </Dialog>
    </div>
  );
}

function FileTable({ rows, trash, actions, dim }) {
  return (
    <div className={`overflow-hidden rounded-xl border bg-card shadow-xs transition-opacity ${dim ? 'opacity-60' : ''}`}>
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Name</TableHead>
            <TableHead className="hidden w-28 sm:table-cell">Size</TableHead>
            <TableHead className="hidden w-36 sm:table-cell">Changed</TableHead>
            <TableHead className="w-14"><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((item) => {
            const isFolder = item.mimeType === undefined;
            const Icon = isFolder ? Folder : iconFor(item.mimeType);
            return (
              <TableRow key={item.id}>
                <TableCell className="pl-4">
                  <button type="button" disabled={trash && isFolder} className="flex w-full items-center gap-3 text-left outline-none focus-visible:underline" onClick={() => actions.open(item)}>
                    <Icon className={`size-4 shrink-0 ${isFolder ? 'fill-current' : 'text-muted-foreground'}`} />
                    <span className="truncate font-medium">{item.name}</span>
                    {item.shareUrl && <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-label="Shared" />}
                  </button>
                </TableCell>
                <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">{isFolder ? '' : bytes(item.size)}</TableCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell">{ago(item.updatedAt)}</TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${item.name}`}><MoreHorizontal /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {trash ? (
                        <>
                          <DropdownMenuItem onSelect={() => actions.restore(item)}><RotateCcw /> Restore</DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onSelect={() => actions.destroy(item)}><Trash2 /> Delete forever</DropdownMenuItem>
                        </>
                      ) : (
                        <>
                          {!isFolder && <DropdownMenuItem onSelect={() => actions.download(item)}><Download /> Download</DropdownMenuItem>}
                          {!isFolder && <DropdownMenuItem onSelect={() => actions.share(item)}><Link2 /> Share</DropdownMenuItem>}
                          <DropdownMenuItem onSelect={() => actions.rename(item)}><Pencil /> Rename</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => actions.move(item)}><FolderInput /> Move</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => actions.trash(item)}><Trash2 /> Move to trash</DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function Uploads({ uploads, dismiss }) {
  if (!uploads.length) return null;
  return (
    <section aria-label="Uploads" className="fixed right-4 bottom-4 z-30 max-h-72 w-80 max-w-[calc(100vw-2rem)] divide-y overflow-y-auto rounded-xl border bg-popover shadow-lg">
      {uploads.map((upload) => (
        <div key={upload.id} className="grid grid-cols-[1fr_auto] items-center gap-x-2 px-4 py-2.5">
          <span className="truncate text-sm">{upload.name}</span>
          <Button variant="ghost" size="icon-xs" aria-label={upload.status === 'uploading' ? 'Cancel upload' : 'Dismiss'} onClick={() => dismiss(upload)}><X /></Button>
          {upload.status === 'uploading' ? (
            <Progress value={upload.progress} className="col-span-2 h-1" />
          ) : (
            <span className={`col-span-2 text-xs ${upload.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>{upload.status === 'failed' ? upload.error : 'Uploaded'}</span>
          )}
        </div>
      ))}
    </section>
  );
}

export function Preview({ file }) {
  const { data, error, reload } = useResource(`/drive/files/${file.id}/url`);
  const { data: download } = useResource(`/drive/files/${file.id}/url?download=true`);
  return (
    <DialogContent className="flex h-[90svh] flex-col gap-3 sm:max-w-5xl">
      <DialogHeader className="flex-row items-center justify-between gap-4 pr-8">
        <div className="min-w-0">
          <DialogTitle className="truncate leading-snug">{file.name}</DialogTitle>
          <DialogDescription>{bytes(file.size)} · {day(file.createdAt)}</DialogDescription>
        </div>
        {download && <Button variant="outline" size="sm" asChild><a href={download.url}><Download /> Download</a></Button>}
      </DialogHeader>
      <div className="flex min-h-0 flex-1">{error ? <LoadError error={error} retry={reload} /> : <FilePreview file={file} url={data?.url} downloadUrl={download?.url} />}</div>
    </DialogContent>
  );
}

function Share({ file, onChange }) {
  const [link, setLink] = useState(file.shareUrl ? { url: file.shareUrl, expiresAt: file.shareExpires } : null);
  const [days, setDays] = useState('7');

  const run = async (work) => {
    try {
      await work();
      onChange();
    } catch (problem) {
      toast.error(problem.message);
    }
  };
  const create = () => run(async () => setLink(await api.post('/drive/share', { id: file.id, days: days === 'never' ? null : Number(days) })));
  const stop = () => run(async () => { await api.post('/drive/unshare', { id: file.id }); setLink(null); });

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="truncate leading-snug">Share {file.name}</DialogTitle>
        <DialogDescription>{link ? `Anyone with this link can open the file${link.expiresAt ? ` until ${day(link.expiresAt)}` : ''}.` : 'Creates a public link. Anyone who has it can open the file.'}</DialogDescription>
      </DialogHeader>
      {link ? (
        <div className="flex gap-2">
          <Input readOnly value={link.url} aria-label="Public link" onFocus={(e) => e.target.select()} />
          <CopyButton value={link.url} label="Copy link" variant="outline" size="icon" />
        </div>
      ) : (
        <Field orientation="horizontal">
          <FieldLabel htmlFor="days" className="flex-1">Link works for</FieldLabel>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger id="days" className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">1 day</SelectItem>
              <SelectItem value="7">7 days</SelectItem>
              <SelectItem value="30">30 days</SelectItem>
              <SelectItem value="never">No limit</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      )}
      <DialogFooter>{link ? <Button variant="outline" onClick={stop}>Stop sharing</Button> : <Button onClick={create}>Create link</Button>}</DialogFooter>
    </DialogContent>
  );
}

function Move({ item, close }) {
  const [folder, setFolder] = useState(null);
  const { data, error, loading, reload } = useResource(`/drive?${query({ folder })}`);
  const folders = data?.folders.filter((entry) => entry.id !== item.id) || [];
  const path = data?.path || [];

  const move = async () => {
    try {
      await api.post('/drive/move', { id: item.id, type: item.type, folderId: folder });
      toast.success('Moved');
      close();
    } catch (problem) {
      toast.error(problem.message);
    }
  };

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="truncate leading-snug">Move {item.name}</DialogTitle>
        <DialogDescription>To: {['All files', ...path.map((step) => step.name)].join(' / ')}</DialogDescription>
      </DialogHeader>
      {error ? (
        <LoadError error={error} retry={reload} />
      ) : (
        <div className={`h-60 overflow-y-auto rounded-lg border p-1 ${loading ? 'opacity-60' : ''}`}>
          {folder && <Button variant="ghost" className="w-full justify-start" onClick={() => setFolder(path.at(-2)?.id || null)}><ArrowLeft /> Back</Button>}
          {folders.map((entry) => (
            <Button key={entry.id} variant="ghost" className="w-full justify-start" onClick={() => setFolder(entry.id)}>
              <Folder className="fill-current" /> <span className="truncate">{entry.name}</span> <ChevronRight className="ml-auto" />
            </Button>
          ))}
          {data && !folders.length && <p className="p-4 text-center text-sm text-muted-foreground">No folders here</p>}
        </div>
      )}
      <DialogFooter><Button onClick={move} disabled={loading}>Move here</Button></DialogFooter>
    </DialogContent>
  );
}
