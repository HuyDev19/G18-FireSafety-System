import { useCallback, useMemo } from 'react';
import { getFacilityViolations } from './facilityViolations.api';
import type { ViolationQuery, ViolationResource, FacilityViolationsPage } from './facilityViolations.types';
import { useViolationResource } from './useViolationResource';

/** Controlled query: the tab owns filter/page controls and resets its page when filters change. */
export function useFacilityViolations(query: ViolationQuery, enabled = false, navigationKey = '') {
  const { facilityId, page = 1, limit = 20, status, severity } = query;
  const request = useMemo(() => ({ facilityId, page, limit, status, severity }), [facilityId, page, limit, status, severity]);
  const key = JSON.stringify([navigationKey, request]);
  const load = useCallback((signal: AbortSignal) => getFacilityViolations(request, signal), [request]);
  const { resource, retry, refresh } = useViolationResource(key, enabled, load);
  const list: ViolationResource<FacilityViolationsPage> = resource.status === 'success' && resource.data.data.length === 0
    ? { ...resource, status: 'empty' } : resource;
  return { list, retry, refresh };
}
