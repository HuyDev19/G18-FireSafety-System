import { uploadEvidence } from '../violations.api';
import type { Evidence } from '../violations.types';
import type { RemediationData } from './remediationData';
import { buildRemediationNote } from './remediationNote';

/**
 * Điểm nối duy nhất gửi dữ liệu khắc phục lên backend, đi cùng ảnh đầu tiên.
 * API hiện chỉ nhận note nên dữ liệu được ghi thành chữ. Khi backend có remediationData,
 * chỉ cần đổi hàm này để gửi thẳng `data`.
 */
export function submitRemediation({ violationId, file, data, caption, signal }: {
  violationId: string;
  file: File;
  data: RemediationData;
  caption: string;
  signal?: AbortSignal;
}): Promise<Evidence> {
  return uploadEvidence(violationId, file, buildRemediationNote(data, caption), signal);
}
