import { useState } from 'react';
import { useAuthStore } from '../../../../stores/useAuthStore';
import type { ViolationDetail } from '../violations.types';
import { buildRemediationNote, buildSecondaryPhotoNote, noteLimit, parseRemediationNote } from './remediationNote';
import { emptyDeclaration, maxPhotos } from './remediationTypes';
import type { ReportPhoto } from './remediationTypes';
import { RemediationWizardBody } from './RemediationWizardBody';
import { useReportUpload } from './useReportUpload';

export function OwnerRemediationWizard({
  item,
  supplement,
  onClose,
  onSaved,
  onComplete,
  setBusy,
}: {
  item: ViolationDetail;
  supplement: boolean;
  onClose: () => void;
  onSaved: () => void;
  onComplete: () => void;
  setBusy: (busy: boolean) => void;
}) {
  const ownerId = useAuthStore(state => state.user?.id);
  const [previous] = useState(() =>
    supplement
      ? [...item.evidences]
          .reverse()
          .filter(e => e.uploadedByRole === 'OWNER')
          .map(e => parseRemediationNote(e.note))
          .find(Boolean) ?? undefined
      : undefined,
  );
  const [maximum] = useState(() => Math.max(0, maxPhotos - item.evidences.length));
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [data, setData] = useState(previous?.data ?? emptyDeclaration);
  const [photos, setPhotos] = useState<ReportPhoto[]>([]);
  const [error, setError] = useState('');
  const [attempted, setAttempted] = useState(false);

  const firstCaption = photos[0]?.caption.trim() ?? '';
  const firstNote = previous ? buildSecondaryPhotoNote(0, photos.length || 1, firstCaption) : buildRemediationNote(data, firstCaption);
  const over = !previous && firstNote.length > noteLimit;

  const noteFor = (index: number) =>
    index === 0 && !previous
      ? firstNote
      : buildSecondaryPhotoNote(index, photos.length, photos[index]?.caption);

  const upload = useReportUpload({
    item,
    ownerId: ownerId ?? '',
    photos,
    noteFor,
    supplemental: supplement,
    busyChanged: setBusy,
    saved: onSaved,
    finished: onComplete,
    update: (key, state, detail) =>
      setPhotos(list => list.map(p => (p.key === key ? { ...p, state, error: detail } : p))),
  });

  function send(onlyKey?: string) {
    if (!ownerId || over) return;
    setAttempted(true);
    void upload.send(onlyKey);
  }

  return (
    <section
      aria-label={supplement ? 'Bổ sung ảnh minh chứng' : 'Báo cáo khắc phục'}
      className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4"
    >
      <h4 className="text-base font-bold text-[#0d3b6e]">
        {supplement ? 'Bổ sung ảnh minh chứng' : 'Báo cáo khắc phục'}
      </h4>
      <RemediationWizardBody
        violation={item}
        step={step}
        data={data}
        photos={photos}
        error={error}
        uploadError={upload.error}
        attempted={attempted}
        busy={upload.busy}
        hasPreviousDeclaration={Boolean(previous)}
        maximum={maximum}
        onStepChange={setStep}
        onDataChange={setData}
        onPhotosChange={setPhotos}
        onErrorChange={setError}
        onSend={send}
        onCancel={onClose}
      />
    </section>
  );
}
