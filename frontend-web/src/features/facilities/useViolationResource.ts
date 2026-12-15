import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { normalizeViolationError } from './facilityViolations.api';
import { captureViolationSession, isViolationSessionCurrent } from './facilityViolations.permissions';
import type { ViolationResource } from './facilityViolations.types';

/** Shared request lifecycle for the list and the opened detail; no global cache or persistence. */
export function useViolationResource<T>(key: string, enabled: boolean, load: (signal: AbortSignal) => Promise<T>) {
  const session = useAuthStore();
  const scope = JSON.stringify(session.user);
  const owner = useMemo(captureViolationSession,
    [session.user, session.token, session.refreshToken, session.isMfaAuthenticated, scope]);
  const [attempt, setAttempt] = useState(0);
  const [sessionVersion, setSessionVersion] = useState(0);
  const generation = useRef(0);
  const [snapshot, setSnapshot] = useState<{
    key: string; attempt: number; generation: number; owner: typeof owner; result: ViolationResource<T>;
  } | null>(null);
  const allowed = enabled && isViolationSessionCurrent(owner);
  useEffect(() => {
    if (!allowed) { setSnapshot(null); return; }
    const controller = new AbortController();
    const requestGeneration = ++generation.current;
    let active = true;
    const current = () => active && !controller.signal.aborted && requestGeneration === generation.current
      && isViolationSessionCurrent(owner);
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!isViolationSessionCurrent(owner)) {
        controller.abort();
        if (generation.current === requestGeneration) {
          generation.current++;
          setSnapshot(null);
          // Also reload if a batched session change returns to the same user/token references.
          setSessionVersion((value) => value + 1);
        }
      }
    });
    const commit = (result: ViolationResource<T>) => {
      if (current()) setSnapshot({ key, attempt, generation: requestGeneration, owner, result });
    };
    commit({ status: 'loading', data: null, error: null });
    void load(controller.signal).then(
      (data) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        const normalized = normalizeViolationError(error);
        commit(normalized.code === 'CANCELED' ? { status: 'canceled', data: null, error: null }
          : { status: 'error', data: null, error: normalized });
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [key, allowed, load, owner, attempt, sessionVersion]);

  const resource: ViolationResource<T> = !allowed ? { status: 'idle', data: null, error: null }
    : snapshot?.key === key && snapshot.attempt === attempt && snapshot.owner === owner
      && snapshot.generation === generation.current && isViolationSessionCurrent(snapshot.owner)
      ? snapshot.result : { status: 'loading', data: null, error: null };
  const refresh = useCallback(() => {
    // Immediately invalidate responses already queued by the transport, before effect cleanup.
    generation.current++;
    setAttempt((value) => value + 1);
  }, []);
  const retry = useCallback(() => {
    if (resource.status === 'error' || resource.status === 'canceled') refresh();
  }, [resource.status, refresh]);
  return { resource, retry, refresh };
}
