import { useEffect, useRef, useState } from 'react';
import { errorText } from '../violations.api';
import type { ViolationDetail } from '../violations.types';
import type { ReportPhoto } from './remediationTypes';
import { createUploadRunState, uploadViolationPhotos } from './uploadSequential';

export function useReportUpload({
  item,
  ownerId,
  photos,
  noteFor,
  update,
  supplemental,
  busyChanged,
  saved,
  finished,
}: {
  item: ViolationDetail;
  ownerId: string;
  photos: ReportPhoto[];
  noteFor: (index: number) => string;
  update: (key: string, state: ReportPhoto['state'], error?: string) => void;
  supplemental: boolean;
  busyChanged: (value: boolean) => void;
  saved: () => void;
  finished: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController>();
  const runState = useRef(createUploadRunState());

  useEffect(() => () => active.current?.abort(), []);

  async function send(only?: string) {
    if (active.current || !photos.length) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    busyChanged(true);
    setError('');
    const signal = controller.signal;
    let changed = false;

    try {
      const outcome = await uploadViolationPhotos({
        violationId: item.id,
        ownerId,
        photos,
        noteFor,
        supplemental,
        signal,
        state: runState.current,
        onlyKey: only,
        onPhotoState: update,
      });
      changed = outcome.changed;
      if (outcome.staleError) {
        saved();
        setError(outcome.staleError);
        return;
      }
      if (outcome.allSent) finished();
    } catch (err) {
      if (!signal.aborted) setError(errorText(err));
    } finally {
      active.current = undefined;
      if (!signal.aborted) {
        setBusy(false);
        busyChanged(false);
        if (changed) saved();
      }
    }
  }

  return { busy, error, send };
}
