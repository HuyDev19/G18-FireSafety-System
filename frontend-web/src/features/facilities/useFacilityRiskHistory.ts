import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { captureViolationSession, isViolationSessionCurrent } from './facilityViolations.permissions';
import { FacilitiesApiError, getFacilityRiskHistory, isFacilitiesRequestCanceled } from './facilities.api';
import type { FacilityRiskHistory } from './facilities.types';

export type FacilityRiskHistoryResource =
  | { status: 'loading' | 'canceled'; data: null; error: null }
  | { status: 'success'; data: FacilityRiskHistory[]; error: null }
  | { status: 'error'; data: null; error: FacilitiesApiError };
const loading: FacilityRiskHistoryResource = { status: 'loading', data: null, error: null };
const fatalRefreshCodes = ['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'];

export function useFacilityRiskHistory(id: string, navigationKey: string) {
  const session = useAuthStore();
  const scope = JSON.stringify(session.user);
  const owner = useMemo(captureViolationSession,
    [session.user, session.token, session.refreshToken, session.isMfaAuthenticated, scope]);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const pending = useRef(false);
  const [snapshot, setSnapshot] = useState<{
    id: string; navigationKey: string; owner: typeof owner;
    attempt: number; generation: number; result: FacilityRiskHistoryResource;
  } | null>(null);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const preservePrevious = useRef(false);
  const [refreshError, setRefreshError] = useState<FacilitiesApiError | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    if (!isViolationSessionCurrent(owner)) { setSnapshot(null); return; }
    const controller = new AbortController();
    const requestGeneration = ++generation.current;
    const previous = snapshotRef.current;
    const keepPrevious = preservePrevious.current && previous?.id === id && previous.navigationKey === navigationKey
      && previous.owner === owner && previous.result.status === 'success';
    let active = true;
    pending.current = true;
    const current = () => active && !controller.signal.aborted
      && generation.current === requestGeneration
      && isViolationSessionCurrent(owner);
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!isViolationSessionCurrent(owner)) {
        controller.abort();
        if (generation.current === requestGeneration) {
          generation.current++;
          setSnapshot(null);
          setSessionVersion((value) => value + 1);
        }
      }
    });
    const commit = (result: FacilityRiskHistoryResource) => {
      if (!current()) return;
      pending.current = result.status === 'loading';
      setSnapshot({ id, navigationKey, owner, attempt, generation: requestGeneration, result });
      preservePrevious.current = false;
      setRefreshing(false);
      setRefreshError(null);
    };
    if (!keepPrevious) commit(loading);
    void getFacilityRiskHistory(id, controller.signal).then(
      ({ data }) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isFacilitiesRequestCanceled(error)) commit({ status: 'canceled', data: null, error: null });
        else {
          const failure = error instanceof FacilitiesApiError ? error : new FacilitiesApiError('UNKNOWN');
          if (current() && keepPrevious && !fatalRefreshCodes.includes(failure.code)) {
            pending.current = false;
            preservePrevious.current = false;
            setRefreshing(false);
            setRefreshError(failure);
          } else commit({ status: 'error', data: null, error: failure });
        }
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); pending.current = false; };
  }, [id, navigationKey, owner, attempt, sessionVersion]);

  const sameResource = snapshot?.id === id && snapshot.navigationKey === navigationKey
    && snapshot.owner === owner && isViolationSessionCurrent(owner);
  const keepVisible = sameResource && snapshot.result.status === 'success' && (refreshing || refreshError !== null);
  const history = sameResource && (keepVisible || (snapshot.attempt === attempt
    && snapshot.generation === generation.current)) ? snapshot.result : loading;
  function refresh() {
    const previous = snapshotRef.current;
    preservePrevious.current = previous?.id === id && previous.navigationKey === navigationKey
      && previous.owner === owner && isViolationSessionCurrent(owner) && previous.result.status === 'success';
    setRefreshing(preservePrevious.current);
    setRefreshError(null);
    generation.current += 1;
    pending.current = true;
    setAttempt((value) => value + 1);
  }

  function retry() {
    if (pending.current || history.status === 'loading'
      || history.error?.code === 'UNAUTHORIZED' || history.error?.code === 'FORBIDDEN') return;
    refresh();
  }
  return { history, retry, refresh, refreshing: !!keepVisible && refreshing, refreshError: keepVisible ? refreshError : null };
}
