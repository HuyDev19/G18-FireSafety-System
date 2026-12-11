import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { isManagementSessionCurrent } from './userManagementSession';
import { getManagedUsers, normalizeManagedUsersError } from './userManagement.api';
import type { ManagedUsersError, ManagedUsersPage, ManagedUsersQuery } from './userManagement.api';

export function useManagedUsers(query: ManagedUsersQuery, enabled: boolean) {
  const session = useAuthStore();
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([query, attempt]);
  const [state, setState] = useState<{
    key: string; session: typeof session; data: ManagedUsersPage | null; error: ManagedUsersError | null;
  } | null>(null);
  useEffect(() => {
    if (!enabled || !isManagementSessionCurrent(session)
      || (session.user?.role !== 'ADMIN' && session.user?.role !== 'LEADER')) return;
    const controller = new AbortController();
    let active = true;
    const current = () => active && !controller.signal.aborted && isManagementSessionCurrent(session);
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!isManagementSessionCurrent(session)) controller.abort();
    });
    setState(null);
    void getManagedUsers(query, controller.signal).then((data) => {
      if (current()) setState({ key, session, data, error: null });
    }, (error: unknown) => {
      if (current()) setState({ key, session, data: null, error: normalizeManagedUsersError(error) });
    });
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [key, enabled, query, session.user, session.token, session.refreshToken, session.isMfaAuthenticated]);
  const visible = enabled && state?.key === key && isManagementSessionCurrent(state.session) ? state : null;
  return {
    data: visible?.data ?? null,
    error: visible?.error ?? null,
    loading: !visible,
    retry: () => setAttempt((value) => value + 1),
  };
}
