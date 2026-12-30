import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { captureViolationSession, isViolationSessionCurrent } from './facilityViolations.permissions';
import { FacilityInspectionsError, getFacilityInspections, normalizeInspectionsError } from './facilityInspections.api';
import type { FacilityInspectionsPage } from './facilityInspections.api';

export function useInspectionSession() {
  const session = useAuthStore();
  const scope = JSON.stringify(session.user);
  return useMemo(captureViolationSession,
    [session.user, session.token, session.refreshToken, session.isMfaAuthenticated, scope]);
}
interface Snapshot {
  key: string; owner: ReturnType<typeof useInspectionSession>;
  data: FacilityInspectionsPage | null; error: FacilityInspectionsError | null;
}
export function useFacilityInspections(facilityId: string, page: number, enabled: boolean, navigationKey: string) {
  const owner = useInspectionSession();
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const generation = useRef(0), pending = useRef(false);
  const key = JSON.stringify([facilityId, page, navigationKey, attempt]);
  const authenticated = isViolationSessionCurrent(owner) && owner.user?.mustChangePassword !== true;
  useEffect(() => {
    if (!enabled || !authenticated) { setSnapshot(null); pending.current = false; return; }
    const controller = new AbortController(), requestId = ++generation.current;
    let active = true;
    pending.current = true;
    setSnapshot(null);
    const current = () => active && !controller.signal.aborted && generation.current === requestId && isViolationSessionCurrent(owner);
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!isViolationSessionCurrent(owner)) { controller.abort(); generation.current++; setSnapshot(null); }
    });
    const timer = window.setTimeout(() => {
      if (!current()) return;
      void getFacilityInspections(facilityId, page, owner.user?.role === 'OWNER', controller.signal).then(
        (data) => { if (current()) setSnapshot({ key, owner, data, error: null }); },
        (error: unknown) => {
          if (current()) setSnapshot({ key, owner, data: null, error: normalizeInspectionsError(error) });
        },
      ).finally(() => { if (active && generation.current === requestId) pending.current = false; });
    }, 0);
    return () => { active = false; controller.abort(); unsubscribe(); window.clearTimeout(timer); pending.current = false; };
  }, [enabled, authenticated, key, facilityId, page, navigationKey, owner]);
  const current = enabled && authenticated && snapshot?.key === key && snapshot.owner === owner;
  return {
    data: current ? snapshot.data : null,
    error: !authenticated ? new FacilityInspectionsError('UNAUTHORIZED') : current ? snapshot.error : null,
    loading: enabled && authenticated && !current,
    refresh: () => {
      if (!enabled || !authenticated || pending.current) return;
      generation.current++;
      pending.current = true;
      setAttempt((value) => value + 1);
    },
  };
}
