import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

/** Load a GET endpoint. Keeps showing the previous data while a new path loads. */
export function useResource(path) {
  const [state, setState] = useState({ data: null, error: null, path: null });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const run = (latest.current += 1);
    try {
      const data = await api.get(path);
      if (run === latest.current) setState({ data, error: null, path });
    } catch (error) {
      if (run === latest.current) setState((current) => ({ ...current, error, path }));
    }
  }, [path]);

  useEffect(() => {
    reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  return { data: state.data, error: state.error, loading: state.path !== path, reload };
}
