import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText, getDetail } from '../violations.api';
import type { Violation } from '../violations.types';
import {
  createEmptyDraft,
  hasDraftInput,
  isDraftReady,
} from './OwnerViolationAccordionItem';
import type { ViolationDraft } from './OwnerViolationAccordionItem';
import { buildRemediationNote, buildSecondaryPhotoNote } from './remediationNote';
import { createUploadRunState, uploadViolationPhotos } from './uploadSequential';
import type { UploadRunState } from './uploadSequential';

export function useOwnerBatchRemediation({
  ownerId,
  violations,
  refreshList,
}: {
  ownerId: string;
  violations: Violation[];
  refreshList: () => void;
}) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, ViolationDraft>>({});
  const [existingCounts, setExistingCounts] = useState<Record<string, number>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string }>();
  const [justSubmittedIds, setJustSubmittedIds] = useState<Record<string, boolean>>({});

  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const runStates = useRef(new Map<string, UploadRunState>());
  const activeUpload = useRef<AbortController>();
  const detailControllers = useRef(new Map<string, AbortController>());

  useEffect(() => () => {
    activeUpload.current?.abort();
    detailControllers.current.forEach(c => c.abort());
  }, []);

  const reportable = violations.filter(v => v.status === 'OPEN' || v.status === 'OVERDUE');
  const readyViolations = reportable.filter(v => isDraftReady(drafts[v.id], v));
  const hasUnsaved = batchBusy || sendingId !== null || reportable.some(v => hasDraftInput(drafts[v.id]));

  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsaved]);

  const updateDraft = useCallback((id: string, updater: (prev: ViolationDraft) => ViolationDraft) => {
    setDrafts((prev) => {
      const current = prev[id] ?? createEmptyDraft();
      return { ...prev, [id]: updater(current) };
    });
  }, []);

  function fetchExistingCount(id: string) {
    if (existingCounts[id] !== undefined || detailControllers.current.has(id)) return;
    const controller = new AbortController();
    detailControllers.current.set(id, controller);
    getDetail(id, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) {
          setExistingCounts(prev => ({ ...prev, [id]: detail.evidences.length }));
        }
      })
      .catch(() => {})
      .finally(() => {
        detailControllers.current.delete(id);
      });
  }

  function toggleAccordion(v: Violation) {
    const nextOpen = !expandedIds[v.id];
    setExpandedIds(prev => ({ ...prev, [v.id]: nextOpen }));
    if (nextOpen) fetchExistingCount(v.id);
  }

  async function executeUpload(v: Violation, signal: AbortSignal, onlyKey?: string) {
    const current = draftsRef.current[v.id];
    if (!current || !current.photos.length) return { changed: false, allSent: false };

    let state = runStates.current.get(v.id);
    if (!state) {
      state = createUploadRunState();
      runStates.current.set(v.id, state);
    }

    const photosSnapshot = current.photos;
    const dataSnapshot = current.data;
    const firstCaption = photosSnapshot[0]?.caption.trim() ?? '';
    const noteFor = (index: number) =>
      index === 0
        ? buildRemediationNote(dataSnapshot, firstCaption)
        : buildSecondaryPhotoNote(index, photosSnapshot.length, photosSnapshot[index]?.caption);

    updateDraft(v.id, prev => ({ ...prev, attempted: true, error: '' }));

    try {
      const outcome = await uploadViolationPhotos({
        violationId: v.id,
        ownerId,
        photos: photosSnapshot,
        noteFor,
        supplemental: false,
        signal,
        state,
        onlyKey,
        onPhotoState: (key, photoState, detail) => {
          updateDraft(v.id, prev => ({
            ...prev,
            photos: prev.photos.map(p => (p.key === key ? { ...p, state: photoState, error: detail } : p)),
          }));
        },
      });

      if (outcome.staleError) {
        updateDraft(v.id, prev => ({ ...prev, error: outcome.staleError ?? '' }));
        return { changed: outcome.changed, allSent: false };
      }
      if (outcome.allSent) {
        updateDraft(v.id, prev => ({ ...prev, completed: true, error: '' }));
        setJustSubmittedIds(prev => ({ ...prev, [v.id]: true }));
        setExpandedIds(prev => ({ ...prev, [v.id]: false }));
      } else {
        setExpandedIds(prev => ({ ...prev, [v.id]: true }));
        updateDraft(v.id, prev => ({ ...prev, step: 3 }));
      }
      return { changed: outcome.changed, allSent: outcome.allSent };
    } catch (err) {
      if (!signal.aborted) {
        updateDraft(v.id, prev => ({ ...prev, error: errorText(err), step: 3 }));
        setExpandedIds(prev => ({ ...prev, [v.id]: true }));
      }
      return { changed: false, allSent: false };
    }
  }

  async function sendSingle(v: Violation, onlyKey?: string) {
    if (!ownerId || activeUpload.current || batchBusy || sendingId) return;
    const controller = new AbortController();
    activeUpload.current = controller;
    setSendingId(v.id);
    setBanner(undefined);
    try {
      const outcome = await executeUpload(v, controller.signal, onlyKey);
      if (controller.signal.aborted) return;
      if (outcome.allSent) {
        setBanner({ tone: 'success', text: 'Đã gửi minh chứng, đang chờ cán bộ nghiệm thu.' });
        refreshList();
      } else if (outcome.changed) {
        refreshList();
      }
    } finally {
      activeUpload.current = undefined;
      if (!controller.signal.aborted) setSendingId(null);
    }
  }

  async function sendAllReady() {
    if (!ownerId || activeUpload.current || batchBusy || sendingId || !readyViolations.length) return;
    const controller = new AbortController();
    activeUpload.current = controller;
    setBatchBusy(true);
    setBanner(undefined);

    const queue = [...readyViolations];
    let succeeded = 0;
    let failed = 0;
    let anyChanged = false;

    try {
      for (const item of queue) {
        if (controller.signal.aborted) break;
        setSendingId(item.id);
        const outcome = await executeUpload(item, controller.signal);
        if (outcome.changed) anyChanged = true;
        if (outcome.allSent) succeeded += 1;
        else failed += 1;
      }

      if (controller.signal.aborted) return;
      if (anyChanged) refreshList();

      if (failed === 0 && succeeded > 0) {
        setBanner({
          tone: 'success',
          text: `Đã gửi minh chứng cho ${succeeded} vi phạm, đang chờ cán bộ nghiệm thu.`,
        });
      } else if (succeeded > 0 && failed > 0) {
        setBanner({
          tone: 'error',
          text: `Đã gửi ${succeeded} vi phạm; còn ${failed} vi phạm gặp lỗi. Vui lòng mở từng mục lỗi để thử lại riêng.`,
        });
      } else if (failed > 0) {
        setBanner({
          tone: 'error',
          text: 'Chưa thể hoàn tất gửi minh chứng. Vui lòng kiểm tra và thử lại riêng từng mục bị lỗi.',
        });
      }
    } finally {
      activeUpload.current = undefined;
      if (!controller.signal.aborted) {
        setSendingId(null);
        setBatchBusy(false);
      }
    }
  }

  return {
    reportableCount: reportable.length,
    readyCount: readyViolations.length,
    expandedIds,
    drafts,
    existingCounts,
    sendingId,
    batchBusy,
    banner,
    justSubmittedIds,
    toggleAccordion,
    updateDraft,
    sendSingle,
    sendAllReady,
  };
}
