import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { normalizeViolationError, uploadViolationEvidence } from './facilityViolations.api';
import { canUploadViolationEvidence, captureViolationSession, isViolationSessionCurrent } from './facilityViolations.permissions';
import { violationAccessContext, type ViolationFacilityContext } from './facilityViolations.presentation';
import { ViolationApiError, type FacilityViolationDetail, type ViolationUploadInput, type ViolationUploadResult } from './facilityViolations.types';

/** Mutation lives with the detail dialog, so hiding the form cannot discard an uncertain outcome. */
export function useViolationEvidenceUpload(facility: ViolationFacilityContext, violation: FacilityViolationDetail | null,
  onSuccess: (result: ViolationUploadResult) => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ViolationApiError | null>(null);
  const controller = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const reconcileRequired = useRef(false);
  const generation = useRef(0);
  const successRef = useRef(onSuccess);
  successRef.current = onSuccess;
  useEffect(() => () => {
    generation.current++;
    controller.current?.abort();
  }, [facility.id, violation?.id]);

  async function submit(input: ViolationUploadInput) {
    if (locked.current || reconcileRequired.current) return;
    const owner = captureViolationSession();
    if (!violation || !isViolationSessionCurrent(owner)
      || !canUploadViolationEvidence(useAuthStore.getState().user, violation, violationAccessContext(facility))) {
      setError(new ViolationApiError('FORBIDDEN'));
      return;
    }
    locked.current = true;
    const current = ++generation.current;
    const request = new AbortController();
    controller.current = request;
    setError(null);
    setPending(true);
    try {
      const result = await uploadViolationEvidence(facility.id, violation.id, input, request.signal);
      if (current === generation.current && isViolationSessionCurrent(owner)) successRef.current(result);
    } catch (cause) {
      if (current !== generation.current || !isViolationSessionCurrent(owner)) return;
      const failure = normalizeViolationError(cause);
      reconcileRequired.current = failure.requiresReconciliation;
      setError(failure);
    } finally {
      if (current === generation.current) {
        locked.current = false;
        controller.current = null;
        setPending(false);
      }
    }
  }
  function resetAfterReconciliation() {
    if (locked.current) return;
    reconcileRequired.current = false;
    setError(null);
  }
  return { pending, error, submit, cancel: () => controller.current?.abort(), resetAfterReconciliation };
}
