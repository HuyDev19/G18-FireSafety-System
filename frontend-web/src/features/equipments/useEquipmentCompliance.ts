import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  EquipmentApiError,
  isEquipmentRequestCanceled,
} from './equipments.api';
import { getEquipmentComplianceByFacility } from './equipmentCompliance.api';
import type { EquipmentCompliance } from './equipments.types';

type ComplianceResource = {
  status: 'idle' | 'loading' | 'success' | 'error' | 'canceled';
  data: EquipmentCompliance | null;
  error: EquipmentApiError | null;
};

const idle: ComplianceResource = { status: 'idle', data: null, error: null };
const loading: ComplianceResource = { status: 'loading', data: null, error: null };

export function useEquipmentCompliance(facilityId: string | null, enabled = true) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const [requestVersion, setRequestVersion] = useState(0);
  const [state, setState] = useState<{
    facilityId: string;
    user: typeof user;
    token: typeof token;
    requestVersion: number;
    resource: ComplianceResource;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !facilityId) return;
    const controller = new AbortController();
    let active = true;
    const isCurrent = () => active && !controller.signal.aborted
      && useAuthStore.getState().user === user && useAuthStore.getState().token === token;
    const unsubscribe = useAuthStore.subscribe((session) => {
      if (session.user !== user || session.token !== token) controller.abort();
    });
    const commit = (resource: ComplianceResource) => {
      if (isCurrent()) setState({ facilityId, user, token, requestVersion, resource });
    };

    commit(loading);
    void getEquipmentComplianceByFacility(facilityId, controller.signal).then(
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
  }, [enabled, facilityId, user, token, requestVersion]);

  const resource: ComplianceResource = !enabled || !facilityId
    ? idle
    : state?.facilityId === facilityId && state.user === user && state.token === token
      && state.requestVersion === requestVersion ? state.resource : loading;

  const refresh = () => setRequestVersion((value) => value + 1);
  return { ...resource, refresh, retry: refresh };
}
