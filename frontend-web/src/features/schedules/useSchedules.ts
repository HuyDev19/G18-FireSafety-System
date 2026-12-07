import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { hasAuthenticatedSession } from '../auth/authRouting';
import { getSchedules, isSchedulesRequestCanceled, SchedulesApiError } from './schedules.api';
import type { SchedulesQuery } from './schedules.types';

type Resource<T> = { status: 'loading' | 'success' | 'error'; data: T | null; error: SchedulesApiError | null };
const loading = { status: 'loading', data: null, error: null } as const;

export function useScheduleResource<T>(query: SchedulesQuery, enabled: boolean, navigationKey: string, load: (query: SchedulesQuery, signal: AbortSignal) => Promise<T>) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const mfa = useAuthStore((state) => state.isMfaAuthenticated);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    query: SchedulesQuery; navigationKey: string; user: typeof user; token: typeof token; mfa: boolean;
    attempt: number; result: Resource<T>;
  } | null>(null);
  const authorized = hasAuthenticatedSession({ user, token, isMfaAuthenticated: mfa })
    && (user?.role === 'ADMIN' || user?.role === 'LEADER' || user?.role === 'INSPECTOR');

  useEffect(() => {
    if (!enabled || !authorized) return;
    const controller = new AbortController();
    let active = true;
    const ownsSession = () => {
      const next = useAuthStore.getState();
      return next.user === user && next.token === token && next.isMfaAuthenticated === mfa;
    };
    const current = () => active && !controller.signal.aborted && ownsSession();
    const unsubscribe = useAuthStore.subscribe(() => { if (!ownsSession()) controller.abort(); });
    const commit = (result: Resource<T>) => {
      if (current()) setState({ query, navigationKey, user, token, mfa, attempt, result });
    };
    commit(loading);
    void load(query, controller.signal).then(
      (data) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isSchedulesRequestCanceled(error)) return;
        commit({ status: 'error', data: null, error: error instanceof SchedulesApiError ? error : new SchedulesApiError('UNKNOWN') });
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [query, enabled, authorized, navigationKey, user, token, mfa, attempt, load]);

  const current = enabled && authorized && state?.query === query && state.navigationKey === navigationKey
    && state.user === user && state.token === token && state.mfa === mfa && state.attempt === attempt;
  return { resource: current ? state.result : loading, retry: () => setAttempt((value) => value + 1), authorized };
}

export function useSchedules(query: SchedulesQuery, enabled: boolean, navigationKey: string) {
  return useScheduleResource(query, enabled, navigationKey, getSchedules);
}
