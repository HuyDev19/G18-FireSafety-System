import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { FacilitiesApiError, getFacilityById, isFacilitiesRequestCanceled } from './facilities.api';
import type { FacilityDetail } from './facilities.types';

type DetailResource = {
  status: 'loading' | 'success' | 'error' | 'canceled';
  data: FacilityDetail | null;
  error: FacilitiesApiError | null;
};
const loading: DetailResource = { status: 'loading', data: null, error: null };

export function useFacilityDetail(id: string, navigationKey: string) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    id: string; navigationKey: string; user: typeof user; token: typeof token;
    attempt: number; result: DetailResource;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const current = () => active && !controller.signal.aborted
      && useAuthStore.getState().user === user && useAuthStore.getState().token === token;
    const unsubscribe = useAuthStore.subscribe((session) => {
      if (session.user !== user || session.token !== token) controller.abort();
    });
    const commit = (result: DetailResource) => {
      if (current()) setSnapshot({ id, navigationKey, user, token, attempt, result });
    };
    commit(loading);
    void getFacilityById(id, controller.signal).then(
      ({ data }) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isFacilitiesRequestCanceled(error)) commit({ status: 'canceled', data: null, error: null });
        else commit({ status: 'error', data: null, error: error instanceof FacilitiesApiError ? error : new FacilitiesApiError('UNKNOWN') });
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [id, navigationKey, user, token, attempt]);

  // Hide the previous resource during render, before effect cleanup on a new URL/session.
  const detail = snapshot?.id === id && snapshot.navigationKey === navigationKey
    && snapshot.user === user && snapshot.token === token && snapshot.attempt === attempt
    ? snapshot.result : loading;
  return { detail, retry: () => setAttempt((value) => value + 1) };
}
