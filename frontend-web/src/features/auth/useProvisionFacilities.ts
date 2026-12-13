import { useEffect, useRef, useState } from 'react';
import { getFacilities, isFacilitiesRequestCanceled } from '../facilities/facilities.api';
import type { FacilitiesPage } from '../facilities/facilities.types';
import { useAuthStore } from '../../stores/useAuthStore';
import { isManagementSessionCurrent } from './userManagementSession';

export function useProvisionFacilities(search: string, page: number) {
  const session = useAuthStore();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    key: string; data?: FacilitiesPage; error?: string;
  }>({ key: '' });
  const lastSearch = useRef('');
  const key = JSON.stringify([search.trim(), page, attempt]);
  useEffect(() => {
    const initiatingSession = useAuthStore.getState();
    const controller = new AbortController();
    let active = true;
    setState({ key });
    const delay = lastSearch.current === search.trim() ? 0 : 350;
    lastSearch.current = search.trim();
    const timer = window.setTimeout(() => {
      if (!isManagementSessionCurrent(initiatingSession)) return;
      void getFacilities({ page, limit: 100, status: 'ACTIVE', search: search.trim() || undefined }, controller.signal)
        .then((data) => {
          if (!active || controller.signal.aborted || !isManagementSessionCurrent(initiatingSession)) return;
          if (data.meta.page !== page || data.meta.limit !== 100) throw new Error('Dữ liệu phân trang không hợp lệ.');
          setState({ key, data });
        }).catch((error: unknown) => {
          if (!active || controller.signal.aborted || !isManagementSessionCurrent(initiatingSession) ||
              isFacilitiesRequestCanceled(error)) return;
          setState({ key, error: error instanceof Error ? error.message : 'Không thể tải danh sách cơ sở.' });
        });
    }, delay);
    return () => { active = false; window.clearTimeout(timer); controller.abort(); };
  }, [key, search, page, session.token, session.user, session.refreshToken, session.isMfaAuthenticated]);
  const current = state.key === key ? state : undefined;
  return {
    data: current?.data, error: current?.error,
    loading: !current?.data && !current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
