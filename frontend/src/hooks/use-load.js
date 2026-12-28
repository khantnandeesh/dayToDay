import { useEffect, useEffectEvent, useState } from 'react';

/** Run something slow for `subject` and keep its result, ignoring answers that arrive after it changed. */
export function useLoad(work, subject) {
  const [state, setState] = useState({});
  const run = useEffectEvent(work);
  useEffect(() => {
    let current = true;
    Promise.resolve().then(() => run()).then(
      (data) => current && setState({ subject, data }),
      (error) => current && setState({ subject, error: error instanceof Error ? error : new Error('This file could not be opened.') })
    );
    return () => { current = false; };
  }, [subject]);
  return state.subject === subject ? state : {};
}
