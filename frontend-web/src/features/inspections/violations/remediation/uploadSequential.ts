import { errorText, getDetail, uploadEvidence } from '../violations.api';
import { submitRemediation } from './remediation.adapter';
import type { RemediationData } from './remediationData';
import { buildRemediationNote, buildSecondaryPhotoNote, wireNote } from './remediationNote';
import type { ReportPhoto } from './remediationTypes';

export interface UploadRunState {
  attempts: Map<string, Set<string>>;
  confirmed: Set<string>;
  serverIds: Set<string>;
}

export function createUploadRunState(): UploadRunState {
  return {
    attempts: new Map(),
    confirmed: new Set(),
    serverIds: new Set(),
  };
}

export interface UploadSequenceOptions {
  violationId: string;
  ownerId: string;
  photos: ReportPhoto[];
  /** Bản khai gửi cùng ảnh đầu tiên; bỏ trống khi chỉ bổ sung ảnh cho hồ sơ đã khai. */
  remediation?: RemediationData;
  supplemental: boolean;
  signal: AbortSignal;
  state: UploadRunState;
  onlyKey?: string;
  onPhotoState: (key: string, state: ReportPhoto['state'], error?: string) => void;
}

export interface UploadSequenceResult {
  changed: boolean;
  allSent: boolean;
  staleError?: string;
}

export async function uploadViolationPhotos({
  violationId,
  ownerId,
  photos,
  remediation,
  supplemental,
  signal,
  state,
  onlyKey,
  onPhotoState,
}: UploadSequenceOptions): Promise<UploadSequenceResult> {
  if (!photos.length) return { changed: false, allSent: false };

  let changed = false;
  const latest = await getDetail(violationId, signal);
  if (
    latest.status === 'RESOLVED'
    || (supplemental && latest.status !== 'FIXING')
    || (state.confirmed.size > 0 && latest.status !== 'FIXING')
  ) {
    return {
      changed: false,
      allSent: false,
      staleError: 'Trạng thái đã thay đổi. Vui lòng kiểm tra lại hồ sơ.',
    };
  }

  const known = new Set(latest.evidences.map(e => e.id));
  for (const [i, photo] of photos.entries()) {
    if (state.confirmed.has(photo.key) || (onlyKey && photo.key !== onlyKey)) continue;
    if (i > 0 && !state.confirmed.has(photos[0].key)) break;
    if (!onlyKey && photo.state === 'failed') continue;

    const declared = i === 0 ? remediation : undefined;
    const note = declared
      ? buildRemediationNote(declared, photo.caption)
      : buildSecondaryPhotoNote(i, photos.length, photo.caption);
    const baseline = state.attempts.get(photo.key);
    const found = baseline && latest.evidences.find(
      e =>
        !baseline.has(e.id)
        && !state.serverIds.has(e.id)
        && e.uploadedBy.id === ownerId
        && e.fileName === photo.file.name
        && e.fileSize === photo.file.size
        && wireNote(e.note ?? '') === wireNote(note),
    );

    onPhotoState(photo.key, 'sending');
    let evidenceId = found?.id;
    if (!evidenceId) {
      state.attempts.set(photo.key, new Set(known));
      try {
        const evidence = declared
          ? await submitRemediation({ violationId, file: photo.file, data: declared, caption: photo.caption, signal })
          : await uploadEvidence(violationId, photo.file, note, signal);
        evidenceId = evidence.id;
      } catch (err) {
        if (signal.aborted) return { changed, allSent: false };
        onPhotoState(photo.key, 'failed', errorText(err));
        if (i === 0) break;
        continue;
      }
    }

    known.add(evidenceId);
    state.serverIds.add(evidenceId);
    state.confirmed.add(photo.key);
    onPhotoState(photo.key, 'sent');
    changed = true;
  }

  return {
    changed,
    allSent: state.confirmed.size === photos.length,
  };
}
