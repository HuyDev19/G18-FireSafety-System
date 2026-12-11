import { useEffect, useState } from 'react';
import { FacilitiesApiError } from '../facilities/facilities.api';
import { SchedulesApiError } from './schedules.api';
import { useAuthStore } from '../../stores/useAuthStore';
import type { ScheduleLookupPage, ScheduleLookupQuery } from './scheduleLookups.api';

export function useScheduleLookups(load: (query: ScheduleLookupQuery, signal: AbortSignal) => Promise<ScheduleLookupPage>) {
  const [search, setSearch] = useState(''), [page, setPage] = useState(1), [attempt, setAttempt] = useState(0);
  const user = useAuthStore((state) => state.user), token = useAuthStore((state) => state.token);
  const mfa = useAuthStore((state) => state.isMfaAuthenticated);
  const key = JSON.stringify([search, page, attempt]);
  const [state, setState] = useState<{ key: string; user: typeof user; token: typeof token; mfa: boolean; data: ScheduleLookupPage | null; error: string | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); let active = true;
    const ownsSession = () => { const next = useAuthStore.getState(); return next.user === user && next.token === token && next.isMfaAuthenticated === mfa; };
    const unsubscribe = useAuthStore.subscribe(() => { if (!ownsSession()) controller.abort(); });
    const commit = (data: ScheduleLookupPage | null, error: string | null) => {
      if (active && !controller.signal.aborted && ownsSession()) setState({ key, user, token, mfa, data, error });
    };
    const timer = window.setTimeout(() => {
      void load({ search: search.trim(), page }, controller.signal).then((data) => {
        const validPage = Math.max(1, Math.min(page, data.meta.totalPages));
        if (active && !controller.signal.aborted && ownsSession() && validPage !== page) setPage(validPage);
        else commit(data, null);
      }, (error: unknown) => commit(null, error instanceof SchedulesApiError || error instanceof FacilitiesApiError ? error.message : 'Chưa thể tải lựa chọn. Vui lòng thử lại; nếu lỗi tiếp diễn, liên hệ quản trị viên.'));
    }, search.trim() ? 350 : 0);
    return () => { active = false; window.clearTimeout(timer); controller.abort(); unsubscribe(); };
  }, [load, search, page, attempt, key, user, token, mfa]);
  const current = state?.key === key && state.user === user && state.token === token && state.mfa === mfa ? state : null;
  return { search, page, data: current?.data ?? null, error: current?.error ?? null, loading: !current,
    changeSearch: (value: string) => { setSearch(value); setPage(1); }, changePage: setPage, retry: () => setAttempt((value) => value + 1) };
}
