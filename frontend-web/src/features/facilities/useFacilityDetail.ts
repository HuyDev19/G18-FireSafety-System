import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { captureViolationSession, isViolationSessionCurrent } from './facilityViolations.permissions';
import { FacilitiesApiError, getFacilityById, isFacilitiesRequestCanceled } from './facilities.api';
import type { FacilityDetail } from './facilities.types';

type DetailResource = {
  status: 'loading' | 'success' | 'error' | 'canceled';
  data: FacilityDetail | null;
  error: FacilitiesApiError | null;
};
const loading: DetailResource = { status: 'loading', data: null, error: null };
const fatalRefreshCodes = ['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'];

export function useFacilityDetail(id: string, navigationKey: string) {
  const session = useAuthStore();
  const scope = JSON.stringify(session.user);
  const owner = useMemo(captureViolationSession,
    [session.user, session.token, session.refreshToken, session.isMfaAuthenticated, scope]);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const [snapshot, setSnapshot] = useState<{
    id: string; navigationKey: string; owner: typeof owner;
    attempt: number; result: DetailResource;
  } | null>(null);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const [preservePrevious, setPreservePrevious] = useState(false);
  const preservePreviousRef = useRef(false);
  const [refreshError, setRefreshError] = useState<FacilitiesApiError | null>(null);

  useEffect(() => {
    if (!isViolationSessionCurrent(owner)) { setSnapshot(null); return; }
    const controller = new AbortController();
    const requestGeneration = ++generation.current;
    const previousDetail = snapshotRef.current;
    const keepPrevious = preservePreviousRef.current && previousDetail?.id === id
      && previousDetail.navigationKey === navigationKey && previousDetail.owner === owner
      && previousDetail.result.status === 'success';
    let active = true;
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
    const commit = (result: DetailResource) => {
      if (!current()) return;
      const next = { id, navigationKey, owner, attempt, result };
      snapshotRef.current = next;
      setSnapshot(next);
      preservePreviousRef.current = false;
      setPreservePrevious(false);
      setRefreshError(null);
    };
    if (!keepPrevious) commit(loading);
    void getFacilityById(id, controller.signal).then(
      ({ data }) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isFacilitiesRequestCanceled(error)) commit({ status: 'canceled', data: null, error: null });
        else {
          const apiError = error instanceof FacilitiesApiError ? error : new FacilitiesApiError('UNKNOWN');
          const previous = snapshotRef.current;
          const canKeepPrevious = keepPrevious && previous?.id === id
            && previous.navigationKey === navigationKey && previous.owner === owner && isViolationSessionCurrent(owner)
            && previous.result.status === 'success' && !fatalRefreshCodes.includes(apiError.code);
          if (current() && canKeepPrevious) {
            preservePreviousRef.current = false;
            setPreservePrevious(false);
            setRefreshError(apiError);
          } else {
            commit({ status: 'error', data: null, error: apiError });
          }
        }
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [id, navigationKey, owner, attempt, sessionVersion]);

  const sameResource = snapshot?.id === id && snapshot.navigationKey === navigationKey
    && snapshot.owner === owner && isViolationSessionCurrent(owner);
  const currentAttempt = sameResource && snapshot.attempt === attempt;
  const hasPreviousDetail = sameResource && snapshot.result.status === 'success';
  const keepVisible = hasPreviousDetail && (preservePrevious || refreshError !== null);
  const detail = currentAttempt ? snapshot.result : keepVisible ? snapshot.result : loading;
  const visibleRefreshError = keepVisible ? refreshError : null;

  function retry() {
    preservePreviousRef.current = false;
    setPreservePrevious(false);
    setRefreshError(null);
    generation.current += 1;
    setAttempt((value) => value + 1);
  }

  function refresh() {
    const previous = snapshotRef.current;
    const canKeepPrevious = previous?.id === id && previous.navigationKey === navigationKey
      && previous.owner === owner && isViolationSessionCurrent(owner) && previous.result.status === 'success';
    preservePreviousRef.current = canKeepPrevious;
    setPreservePrevious(canKeepPrevious);
    setRefreshError(null);
    generation.current += 1;
    setAttempt((value) => value + 1);
  }

  return {
    detail,
    retry,
    refresh,
    refreshing: keepVisible && preservePrevious,
    refreshError: visibleRefreshError,
  };
}
