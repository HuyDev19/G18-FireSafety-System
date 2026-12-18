import { useCallback, useEffect, useState } from 'react';
import { errorText } from './violations.api';

type Loader<T> = (signal: AbortSignal) => Promise<T>;
type Result<T> = { loader: Loader<T>; revision: number; value?: T; error?: string; started: number };

export function useRemote<T>(load: Loader<T>, refreshOnFocus = false) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result<T>>();
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    if (!refreshOnFocus) return;
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refreshOnFocus, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    const started = Date.now();
    load(controller.signal).then(value => {
      if (!controller.signal.aborted) setResult({ loader: load, revision, started, value });
    }).catch(err => {
      if (!controller.signal.aborted) setResult(previous => ({
        loader: load, revision, error: errorText(err),
        value: previous?.loader === load ? previous.value : undefined,
        started: previous?.loader === load ? previous.started : started,
      }));
    });
    return () => controller.abort();
  }, [load, revision]);
  const current = result?.loader === load ? result : undefined;
  return { value: current?.value, error: current?.error, started: current?.started ?? 0,
    loading: current?.revision !== revision, refresh };
}
