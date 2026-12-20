import { useCallback } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { getFacilityViolationDetail } from './facilityViolations.api';
import { visibleViolationEvidences } from './facilityViolations.permissions';
import { useViolationResource } from './useViolationResource';

/** Enable only while a detail is open. refresh() reissues signed URLs via the business endpoint. */
export function useFacilityViolationDetail(facilityId: string, violationId: string | null,
  enabled = false, navigationKey = '') {
  const role = useAuthStore((state) => state.user?.role);
  const load = useCallback(async (signal: AbortSignal) => {
    const detail = await getFacilityViolationDetail(facilityId, violationId ?? '', signal);
    return { ...detail, evidences: visibleViolationEvidences(detail.evidences, role) };
  }, [facilityId, violationId, role]);
  const { resource: detail, retry, refresh } = useViolationResource(
    JSON.stringify([navigationKey, facilityId, violationId]), enabled && violationId !== null, load,
  );
  return { detail, retry, refresh };
}
