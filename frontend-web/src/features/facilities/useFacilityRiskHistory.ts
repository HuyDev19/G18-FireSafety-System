import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { FacilitiesApiError, getFacilityRiskHistory, isFacilitiesRequestCanceled } from './facilities.api';
import type { FacilityRiskHistory } from './facilities.types';

export type FacilityRiskHistoryResource =
  | { status: 'loading' | 'canceled'; data: null; error: null }
  | { status: 'success'; data: FacilityRiskHistory[]; error: null }
  | { status: 'error'; data: null; error: FacilitiesApiError };
const loading: FacilityRiskHistoryResource = { status: 'loading', data: null, error: null };

export function useFacilityRiskHistory(id: string, navigationKey: string) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const pending = useRef(false);
  const [snapshot, setSnapshot] = useState<{
    id: string; navigationKey: string; user: typeof user; token: typeof token;
    attempt: number; generation: number; result: FacilityRiskHistoryResource;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const requestGeneration = ++generation.current;
    let active = true;
    pending.current = true;
    const current = () => active && !controller.signal.aborted
      && generation.current === requestGeneration
      && useAuthStore.getState().user === user && useAuthStore.getState().token === token;
    const unsubscribe = useAuthStore.subscribe((session) => {
      if (session.user !== user || session.token !== token) {
        controller.abort();
        // Invalidate even if an uncooperative transport completes before React cleans up.
        if (generation.current === requestGeneration) generation.current++;
      }
    });
    const commit = (result: FacilityRiskHistoryResource) => {
      if (!current()) return;
      pending.current = result.status === 'loading';
      setSnapshot({ id, navigationKey, user, token, attempt, generation: requestGeneration, result });
    };
    commit(loading);
    void getFacilityRiskHistory(id, controller.signal).then(
      ({ data }) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isFacilitiesRequestCanceled(error)) commit({ status: 'canceled', data: null, error: null });
        else commit({ status: 'error', data: null,
          error: error instanceof FacilitiesApiError ? error : new FacilitiesApiError('UNKNOWN') });
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); pending.current = false; };
  }, [id, navigationKey, user, token, attempt]);

  const history = snapshot?.id === id && snapshot.navigationKey === navigationKey
    && snapshot.user === user && snapshot.token === token && snapshot.attempt === attempt
    && snapshot.generation === generation.current ? snapshot.result : loading;
  function refresh() {
    generation.current += 1;
    pending.current = true;
    setAttempt((value) => value + 1);
  }

  function retry() {
    if (pending.current || history.status === 'loading'
      || history.error?.code === 'UNAUTHORIZED' || history.error?.code === 'FORBIDDEN') return;
    refresh();
  }
  return { history, retry, refresh };
}
