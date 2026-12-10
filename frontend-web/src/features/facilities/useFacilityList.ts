import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { FacilitiesApiError, getFacilities, getFacilityTypes, isFacilitiesRequestCanceled } from './facilities.api';
import type { FacilitiesPage, FacilitiesQuery, FacilityType } from './facilities.types';

type Resource<T> = {
  status: 'loading' | 'success' | 'error' | 'canceled';
  data: T | null;
  error: FacilitiesApiError | null;
};
const loading = { status: 'loading', data: null, error: null } as const;

/** Request ownership includes navigation, query and session, not just completion order. */
export function useFacilityList(query: FacilitiesQuery, enabled: boolean, navigationKey: string) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const [listAttempt, setListAttempt] = useState(0);
  const [typesAttempt, setTypesAttempt] = useState(0);
  const [listState, setListState] = useState<{
    query: FacilitiesQuery; navigationKey: string; user: typeof user; token: typeof token;
    attempt: number; result: Resource<FacilitiesPage>;
  } | null>(null);
  const [typesState, setTypesState] = useState<{
    user: typeof user; token: typeof token; attempt: number; result: Resource<FacilityType[]>;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let active = true;
    const current = () => active && !controller.signal.aborted
      && useAuthStore.getState().user === user && useAuthStore.getState().token === token;
    const unsubscribe = useAuthStore.subscribe((session) => {
      if (session.user !== user || session.token !== token) controller.abort();
    });
    const commit = (result: Resource<FacilitiesPage>) => {
      if (current()) setListState({ query, navigationKey, user, token, attempt: listAttempt, result });
    };
    commit(loading);
    void getFacilities(query, controller.signal).then(
      (data) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isFacilitiesRequestCanceled(error)) commit({ status: 'canceled', data: null, error: null });
        else commit({ status: 'error', data: null, error: error instanceof FacilitiesApiError ? error : new FacilitiesApiError('UNKNOWN') });
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [query, enabled, navigationKey, user, token, listAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const current = () => active && !controller.signal.aborted
      && useAuthStore.getState().user === user && useAuthStore.getState().token === token;
    const unsubscribe = useAuthStore.subscribe((session) => {
      if (session.user !== user || session.token !== token) controller.abort();
    });
    const commit = (result: Resource<FacilityType[]>) => {
      if (current()) setTypesState({ user, token, attempt: typesAttempt, result });
    };
    commit(loading);
    void getFacilityTypes(controller.signal).then(
      ({ data }) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isFacilitiesRequestCanceled(error)) commit({ status: 'canceled', data: null, error: null });
        else commit({ status: 'error', data: null, error: error instanceof FacilitiesApiError ? error : new FacilitiesApiError('UNKNOWN') });
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [user, token, typesAttempt]);

  const list: Resource<FacilitiesPage> = enabled && listState?.query === query
    && listState.navigationKey === navigationKey && listState.user === user && listState.token === token
    && listState.attempt === listAttempt ? listState.result : loading;
  const types: Resource<FacilityType[]> = typesState?.user === user && typesState.token === token
    && typesState.attempt === typesAttempt ? typesState.result : loading;
  return {
    list,
    types,
    listAttempt,
    retryList: () => setListAttempt((value) => value + 1),
    retryTypes: () => setTypesAttempt((value) => value + 1),
  };
}
