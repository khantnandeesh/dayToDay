import { useEffect, useMemo, useState } from 'react';
import { read, utils } from '@e965/xlsx';
import { Button } from '@/components/ui/button';
import { useLoad } from '@/hooks/use-load';
import { decodeText, extension } from '@/lib/file-source';
import { Busy } from './index';

const ROWS = 1000;
const COLUMNS = 100;

export default function Sheet({ source, onError }) {
  const { data: book, error } = useLoad(async () => {
    const bytes = new Uint8Array(await (await source.blob()).arrayBuffer());
    const options = { dense: true, sheetRows: ROWS + 1 };
    return ['csv', 'tsv'].includes(extension(source.name)) ? read(decodeText(bytes), { ...options, type: 'string', raw: true }) : read(bytes, { ...options, type: 'array' });
  }, source);
  const [name, setName] = useState(null);
  useEffect(() => {
    if (error) onError(new Error('This spreadsheet could not be opened. It may be damaged or protected with a password.'));
  }, [error, onError]);

  const active = name ?? book?.SheetNames[0];
  const rows = useMemo(() => {
    const sheet = book?.Sheets[active];
    if (!sheet?.['!ref']) return [];
    const range = utils.decode_range(sheet['!ref']);
    range.s = { r: 0, c: 0 };
    range.e.c = Math.min(range.e.c, COLUMNS - 1);
    return utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: true, range });
  }, [book, active]);
  if (!book) return <Busy />;

  const width = Math.max(0, ...rows.map((row) => row.length));
  return (
    <div className="flex size-full min-w-0 flex-col gap-2">
      <div className="min-h-0 flex-1 overflow-auto rounded-md border bg-background">
        {width === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">This sheet is empty.</p>
        ) : (
          <table className="border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                {Array.from({ length: width + 1 }, (_, index) => (
                  <th key={index} className="sticky top-0 border-r border-b bg-muted px-2 py-1 font-normal text-muted-foreground">{index ? utils.encode_col(index - 1) : ''}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, ROWS).map((row, index) => (
                <tr key={index}>
                  <th className="sticky left-0 border-r border-b bg-muted px-2 py-1 text-right font-normal text-muted-foreground">{index + 1}</th>
                  {Array.from({ length: width }, (_, column) => (
                    <td key={column} className="max-w-80 truncate border-r border-b px-2 py-1" title={row[column]}>{row[column]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {rows.length > ROWS && <p className="text-xs text-muted-foreground">Showing the first {ROWS} rows.</p>}
      {book.SheetNames.length > 1 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto">
          {book.SheetNames.map((sheet) => <Button key={sheet} size="sm" variant={sheet === active ? 'secondary' : 'ghost'} onClick={() => setName(sheet)}>{sheet}</Button>)}
        </div>
      )}
    </div>
  );
}
