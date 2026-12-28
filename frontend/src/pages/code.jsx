import { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import { Play, RotateCcw } from 'lucide-react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/python/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { useTheme } from 'next-themes';
import { Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { MonacoLspClient } from '@/lib/lsp-client';
import { MOD } from '@/lib/platform';
import { cn } from '@/lib/utils';

// Bundled with the app instead of loaded from a public CDN, so no outside script runs next to the vault.
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

const LANGUAGE = { id: 'python', monacoLanguage: 'python', fileName: 'main.py', documentUri: 'file:///workspace/main.py' };
const START = 'print("Hello, world!")\n';
const DRAFT = 'daytoday_code';
const LSP_LABEL = { connected: 'Autocomplete on', connecting: 'Starting autocomplete…', disconnected: 'Autocomplete off' };

const OPTIONS = {
  fontSize: 14,
  fontFamily: '"Geist Mono Variable", Menlo, Consolas, monospace',
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  automaticLayout: true,
  tabSize: 4,
  fixedOverflowWidgets: true,
  overviewRulerBorder: false,
  renderLineHighlight: 'none',
  padding: { top: 14, bottom: 14 },
  scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
};

/** Python prints the most specific frame last. Only our own script counts, not library files. */
const errorLine = (text) => Number([...text.matchAll(/File "(?:<string>|[^"]*(?:main|prog)\.py)", line (\d+)/g)].at(-1)?.[1]) || null;

export default function Code() {
  const { resolvedTheme } = useTheme();
  const [code, setCode] = useState(() => localStorage.getItem(DRAFT) ?? START);
  const [input, setInput] = useState('');
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [lsp, setLsp] = useState('connecting');
  const [editor, setEditor] = useState(null);
  const decorations = useRef(null);
  const runRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => localStorage.setItem(DRAFT, code), 400);
    return () => clearTimeout(timer);
  }, [code]);

  useEffect(() => {
    if (!editor) return undefined;
    const client = new MonacoLspClient({ languageConfig: LANGUAGE, monaco, editor, onStatusChange: setLsp });
    client.connect();
    return () => client.dispose();
  }, [editor]);

  const markLine = useCallback(
    (line) => {
      decorations.current?.clear();
      if (!line || !editor || line > editor.getModel().getLineCount()) return;
      decorations.current = editor.createDecorationsCollection([{ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'error-line' } }]);
      editor.revealLineInCenterIfOutsideViewport(line);
    },
    [editor]
  );

  const run = async () => {
    // Read the editor itself: state can be a keystroke behind when the shortcut follows typing closely.
    const current = editor?.getValue() ?? code;
    if (running || !current.trim()) return;
    setRunning(true);
    markLine(null);
    try {
      const next = await api.post('/code/run', { code: current, input });
      setResult(next);
      if (!next.success) markLine(errorLine(next.error));
    } catch (error) {
      setResult({ success: false, output: '', error: error.message });
    }
    setRunning(false);
  };
  useEffect(() => {
    runRef.current = run;
  });

  const mount = (instance) => {
    instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current());
    setEditor(instance);
  };

  return (
    <Page
      title="Code"
      description="Python 3.12. Scripts run on an outside service, so keep secrets out of them."
      className="max-w-none"
      actions={
        <>
          <Button variant="outline" disabled={running} onClick={() => { setCode(START); setInput(''); setResult(null); markLine(null); }}><RotateCcw /> Reset</Button>
          <Button onClick={run} disabled={running}>{running ? <Spinner /> : <Play />} Run <Kbd className="hidden bg-primary-foreground/15 text-primary-foreground sm:inline-flex">{MOD}↵</Kbd></Button>
        </>
      }
    >
      <div className="grid min-h-0 flex-1 overflow-hidden rounded-xl border bg-card shadow-xs lg:grid-cols-[1fr_24rem]">
        <section className="flex min-h-96 min-w-0 flex-col lg:border-r" aria-label="Editor">
          <div className="flex h-10 items-center justify-between border-b px-4 text-xs text-muted-foreground">
            <span className="font-mono">main.py</span>
            <span>{LSP_LABEL[lsp]}</span>
          </div>
          <div className="min-h-0 flex-1">
            <Editor
              language="python"
              path="main.py"
              value={code}
              theme={resolvedTheme === 'dark' ? 'vs-dark' : 'light'}
              options={OPTIONS}
              loading={<Spinner className="size-5" />}
              onChange={(value) => { setCode(value || ''); decorations.current?.clear(); }}
              onMount={mount}
            />
          </div>
        </section>
        <div className="flex min-w-0 flex-col border-t lg:border-t-0">
          <label htmlFor="stdin" className="flex h-10 items-center border-b px-4 text-xs text-muted-foreground">Input</label>
          <Textarea id="stdin" spellCheck={false} placeholder="Text for input()" value={input} onChange={(e) => setInput(e.target.value)} className="h-28 resize-none rounded-none border-0 bg-transparent px-4 font-mono text-sm shadow-none focus-visible:ring-0 dark:bg-transparent" />
          <div className="flex h-10 items-center justify-between border-y px-4 text-xs text-muted-foreground">
            Output
            {result?.seconds > 0 && <span className="tabular-nums">Exit {result.exitCode} · {result.seconds.toFixed(1)} s</span>}
          </div>
          <div className="max-h-[60svh] min-h-40 flex-1 overflow-auto p-4 font-mono text-sm" aria-live="polite">
            {!result && <p className="font-sans text-muted-foreground">Run the script to see its output.</p>}
            {result?.output && <pre className="break-words whitespace-pre-wrap">{result.output}</pre>}
            {result?.error && <pre className={cn('break-words whitespace-pre-wrap', result.success ? 'text-muted-foreground' : 'text-destructive')}>{result.error}</pre>}
            {result && !result.output && !result.error && <p className="font-sans text-muted-foreground">Finished with no output.</p>}
          </div>
        </div>
      </div>
    </Page>
  );
}
