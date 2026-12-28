import { useEffect, useState } from 'react';
import { ChevronRight, Download, File, Folder } from 'lucide-react';
import { PasswordInput } from '@/components/password-input';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { useLoad } from '@/hooks/use-load';
import { PASSWORD, entrySource, listFolder, readArchive } from '@/lib/archives';
import { bytes } from '@/lib/format';
import { Busy, Preview } from './index';

const PAGE = 500;

export default function Archive({ source, onError }) {
  const { data: entries, error } = useLoad(() => readArchive(source), source);
  const [folder, setFolder] = useState('');
  const [opened, setOpened] = useState(null); // { name, source } once it is unpacked
  const [asking, setAsking] = useState(null); // { entry, error } while a password is needed
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => {
    if (error) {
      console.error(error);
      onError(new Error('This archive could not be opened. It may be damaged or in an unusual format.'));
    }
  }, [error, onError]);
  if (!entries) return <Busy />;

  const open = async (entry) => {
    setBusy(true);
    try {
      setOpened({ source: entrySource(entry, await entry.open(password)) });
      setAsking(null);
    } catch (problem) {
      if (problem.code === PASSWORD) setAsking({ entry, error: problem.message });
      else setOpened({ problem: problem.message, source: { name: entry.path.split('/').at(-1) } });
    }
    setBusy(false);
  };
  const goTo = (path) => {
    setOpened(null);
    setAsking(null);
    setFolder(path);
    setLimit(PAGE);
  };
  const save = async () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await opened.source.blob());
    link.download = opened.source.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };

  const steps = folder.split('/').filter(Boolean);
  const { folders, files } = listFolder(entries, folder);
  const current = opened?.source.name || asking?.entry.path.split('/').at(-1);

  return (
    <div className="flex size-full min-h-0 min-w-0 flex-col gap-2">
      <div className="flex min-h-8 items-center gap-2">
        <nav aria-label="Inside this archive" className="flex min-w-0 flex-1 flex-wrap items-center text-sm">
          <Crumb onClick={() => goTo('')} current={!current && !steps.length}>{source.name}</Crumb>
          {steps.map((step, index) => (
            <Crumb key={index} next onClick={() => goTo(`${steps.slice(0, index + 1).join('/')}/`)} current={!current && index === steps.length - 1}>{step}</Crumb>
          ))}
          {current && <Crumb next current>{current}</Crumb>}
        </nav>
        {busy && <span role="status" className="text-xs text-muted-foreground">Opening…</span>}
        {opened && !opened.problem && <Button size="sm" variant="ghost" onClick={save}><Download /> Save this file</Button>}
      </div>
      {opened ? (
        <div className="flex min-h-0 flex-1">
          {opened.problem ? <p className="m-auto text-sm text-muted-foreground">{opened.problem}</p> : <Preview source={opened.source} />}
        </div>
      ) : asking ? (
        <form className="m-auto grid w-full max-w-xs gap-3" onSubmit={(event) => { event.preventDefault(); open(asking.entry); }}>
          <Field data-invalid={Boolean(asking.error)}>
            <FieldLabel htmlFor="archive-password">Archive password</FieldLabel>
            <PasswordInput id="archive-password" autoFocus required autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} />
            {asking.error && <FieldError>{asking.error}</FieldError>}
          </Field>
          <SubmitButton busy={busy}>Open</SubmitButton>
        </form>
      ) : (
        <ul className="min-h-0 flex-1 divide-y overflow-auto rounded-md border bg-background text-sm">
          {folders.map((entry) => <Row key={entry.name} icon={Folder} name={entry.name} detail={`${entry.count} ${entry.count === 1 ? 'file' : 'files'}`} onClick={() => goTo(`${folder}${entry.name}/`)} />)}
          {files.slice(0, limit).map((entry) => <Row key={entry.path} icon={File} name={entry.name} detail={bytes(entry.size)} disabled={busy} onClick={() => open(entry)} />)}
          {files.length > limit && <li className="p-2 text-center"><Button size="sm" variant="ghost" onClick={() => setLimit(limit + PAGE)}>Show more</Button></li>}
          {!folders.length && !files.length && <li className="p-6 text-center text-muted-foreground">Nothing in here</li>}
        </ul>
      )}
    </div>
  );
}

const Crumb = ({ next, current, onClick, children }) => (
  <>
    {next && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
    {current ? <span aria-current="page" className="truncate px-1 font-medium">{children}</span> : <button type="button" onClick={onClick} className="truncate rounded px-1 text-muted-foreground hover:text-foreground">{children}</button>}
  </>
);

const Row = ({ icon: Icon, name, detail, ...props }) => (
  <li>
    <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/50 focus-visible:bg-muted" {...props}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{detail}</span>
    </button>
  </li>
);
