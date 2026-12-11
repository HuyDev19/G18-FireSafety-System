import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  EquipmentApiError,
  getEquipments,
  getEquipmentsByFacility,
  isEquipmentRequestCanceled,
} from './equipments.api';
import type { EquipmentPage, EquipmentQuery } from './equipments.types';

export type EquipmentResource = {
  status: 'loading' | 'success' | 'error' | 'canceled';
  data: EquipmentPage | null;
  error: EquipmentApiError | null;
};

const loading: EquipmentResource = { status: 'loading', data: null, error: null };

export function useEquipments(
  query: EquipmentQuery,
  options: { enabled?: boolean; facilityId?: string } = {},
) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const enabled = options.enabled ?? true;
  const facilityId = options.facilityId;
  const requestQuery = useMemo(() => ({
    page: query.page,
    limit: query.limit,
    search: query.search,
    facilityId: query.facilityId,
    condition: query.condition,
    expiringWithinDays: query.expiringWithinDays,
    includeExpired: query.includeExpired,
    expiredOnly: query.expiredOnly,
    expiryStatus: query.expiryStatus,
  }), [
    query.page,
    query.limit,
    query.search,
    query.facilityId,
    query.condition,
    query.expiringWithinDays,
    query.includeExpired,
    query.expiredOnly,
    query.expiryStatus,
  ]);
  const queryKey = JSON.stringify({ query: requestQuery, facilityId: facilityId ?? null });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    key: string;
    user: typeof user;
    token: typeof token;
    attempt: number;
    resource: EquipmentResource;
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
    const commit = (resource: EquipmentResource) => {
      if (current()) setState({ key: queryKey, user, token, attempt, resource });
    };

    commit(loading);
    const request = facilityId
      ? getEquipmentsByFacility(facilityId, requestQuery, controller.signal)
      : getEquipments(requestQuery, controller.signal);
    void request.then(
      (data) => commit({ status: 'success', data, error: null }),
      (error: unknown) => {
        if (isEquipmentRequestCanceled(error)) commit({ status: 'canceled', data: null, error: null });
        else commit({
          status: 'error',
          data: null,
          error: error instanceof EquipmentApiError ? error : new EquipmentApiError('UNKNOWN'),
        });
      },
    );

    return () => {
      active = false;
      unsubscribe();
      controller.abort();
    };
  }, [enabled, facilityId, requestQuery, queryKey, user, token, attempt]);

  const resource = enabled && state?.key === queryKey && state.user === user
    && state.token === token && state.attempt === attempt ? state.resource : loading;

  return { ...resource, retry: () => setAttempt((value) => value + 1) };
}
