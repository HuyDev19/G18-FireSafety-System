import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuthStore } from '../../stores/useAuthStore';
import { FacilitiesExcelDialogShell } from './FacilitiesExcelDialogShell';
import { useFacilityViolationDetail } from './useFacilityViolationDetail';
import { ViolationSeverityBadge, ViolationStatusBadge } from './FacilityViolationBadges';
import { FacilityViolationEvidenceList } from './FacilityViolationEvidenceList';
import { FacilityViolationUploadForm } from './FacilityViolationUploadForm';
import { useViolationEvidenceUpload } from './useViolationEvidenceUpload';
import { canUploadViolationEvidence, captureViolationSession, isViolationSessionCurrent, visibleViolationEvidences, type ViolationSession } from './facilityViolations.permissions';
import { canRetryViolation, formatViolationDate, violationAccessContext, type ViolationFacilityContext } from './facilityViolations.presentation';
import type { FacilityViolationDetail, ViolationUploadResult } from './facilityViolations.types';
import './facilitiesExcel.css';

export function FacilityViolationDetailDialog({ facility, violationId, navigationKey, onClose, onUploaded, listRefreshError, refreshVersion = 0 }: {
  facility: ViolationFacilityContext; violationId: string; navigationKey: string; onClose: () => void;
  onUploaded: () => void; listRefreshError?: string; refreshVersion?: number;
}) {
  const user = useAuthStore((state) => state.user);
  const { detail, refresh, retry } = useFacilityViolationDetail(facility.id, violationId, true, navigationKey);
  const observedRefresh = useRef(refreshVersion);
  useEffect(() => {
    if (observedRefresh.current === refreshVersion) return;
    observedRefresh.current = refreshVersion;
    refresh();
  }, [refreshVersion, refresh]);
  const [confirmed, setConfirmed] = useState<{ data: FacilityViolationDetail; owner: ViolationSession;
    source: FacilityViolationDetail | null; evidenceId: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [success, setSuccess] = useState(false);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const errorNotice = useRef<HTMLDivElement>(null);
  const dialogRoot = useRef<HTMLDivElement>(null);
  const restoreFormFocus = useRef(false);
  const accessLost = !!detail.error && ['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'].includes(detail.error.code);
  const staleConfirmation = !!confirmed && !isViolationSessionCurrent(confirmed.owner);
  // An upload acknowledgement must never override a later access denial.
  const acknowledged = !accessLost && !staleConfirmation ? confirmed : null;
  useEffect(() => {
    if (!accessLost && !staleConfirmation) return;
    setConfirmed(null);
    setFormOpen(false);
    setSuccess(false);
    restoreFormFocus.current = false;
    // Hiding the form unmounts its preview and revokes its object URL.
  }, [accessLost, staleConfirmation]);
  const serverFresh = !!acknowledged && detail.status === 'success' && detail.data !== acknowledged.source
    && detail.data.evidences.some((entry) => entry.id.toLowerCase() === acknowledged.evidenceId.toLowerCase());
  const data = acknowledged && !serverFresh ? acknowledged.data : detail.data;
  const loading = detail.status === 'loading' && !acknowledged;
  const syncError = acknowledged && (detail.error || (detail.status === 'success'
    && detail.data !== acknowledged.source && !serverFresh));
  function uploaded(result: ViolationUploadResult) {
    if (!data) return;
    const evidences = new Map(data.evidences.map((entry) => [entry.id.toLowerCase(), entry]));
    evidences.set(result.evidence.id.toLowerCase(), result.evidence);
    setConfirmed({ owner: captureViolationSession(), source: detail.data, evidenceId: result.evidence.id,
      data: { ...data, status: result.violationStatus,
      evidences: visibleViolationEvidences([...evidences.values()], user?.role) } });
    setSuccess(true);
    restoreFormFocus.current = true;
    setFormOpen(false);
    onUploaded();
    refresh();
  }
  const upload = useViolationEvidenceUpload(facility, data, uploaded);
  const allowed = !!data && canUploadViolationEvidence(user, data, violationAccessContext(facility));
  useEffect(() => {
    if (!formOpen && restoreFormFocus.current) {
      if (upload.pending) return;
      restoreFormFocus.current = false;
      (success ? notice.current : upload.error?.requiresReconciliation ? errorNotice.current : uploadButton.current)?.focus({ preventScroll: true });
    }
  }, [formOpen, success, upload.pending, upload.error]);
  function closeForm() {
    upload.cancel();
    restoreFormFocus.current = true;
    setFormOpen(false);
  }
  function reloadDetail() {
    if (upload.pending) return;
    dialogRoot.current?.querySelector<HTMLButtonElement>('[aria-label="Đóng hộp thoại"]')?.focus({ preventScroll: true });
    upload.resetAfterReconciliation();
    setFormOpen(false);
    refresh();
  }
  return createPortal(<div ref={dialogRoot} className="facility-violation-dialog">
    <FacilitiesExcelDialogShell title="Chi tiết vi phạm" description={facility.name}
      canClose busy={loading} onClose={onClose} footer={<button type="button" className="violation-button" onClick={onClose}>Đóng</button>}>
      {success && <p ref={notice} tabIndex={-1} className="violation-upload-success" role="status">Đã nộp minh chứng thành công.</p>}
      {success && listRefreshError && <p className="violation-upload-warning" role="alert">Ảnh đã được nộp nhưng chưa tải lại được danh sách vi phạm. {listRefreshError}</p>}
      {acknowledged && detail.status === 'loading' && <p role="status">Đang cập nhật chi tiết vi phạm…</p>}
      {syncError && <div className="violation-upload-warning" role="alert"><p>Ảnh đã được nộp nhưng chưa đồng bộ được chi tiết vi phạm. {detail.error?.message}</p>
        <button type="button" className="violation-button" onClick={reloadDetail}>Tải lại chi tiết</button></div>}
      {upload.pending && <p role="status">Đang gửi…</p>}
      {upload.error && <div ref={errorNotice} tabIndex={-1} className="violation-upload-error" role="alert"><p>{upload.error.message}</p>
        {upload.error.requiresReconciliation && <button type="button" className="violation-button" onClick={reloadDetail}>Tải lại chi tiết để đối chiếu</button>}</div>}
      {loading ? <div className="violation-state" role="status">Đang tải chi tiết vi phạm…</div>
        : detail.error && !acknowledged ? <div className="violation-state" role="alert"><p>{success ? 'Ảnh đã được nộp nhưng chưa tải lại được chi tiết. ' : ''}{detail.error.message}</p>
          {canRetryViolation(detail.error.code) && <button type="button" className="violation-button" onClick={retry}>Thử lại chi tiết</button>}</div>
        : data ? <>
          <div className="violation-detail-badges"><ViolationSeverityBadge severity={data.severity} /><ViolationStatusBadge status={data.status} /></div>
          <section className="violation-detail-description"><h3>Nội dung vi phạm</h3><p className="violation-prose">{data.description}</p></section>
          <dl className="violation-detail-fields">
            <div><dt>Hạn khắc phục</dt><dd><time dateTime={data.deadline}>{formatViolationDate(data.deadline)}</time></dd></div>
            <div><dt>Thời gian ghi nhận</dt><dd><time dateTime={data.createdAt}>{formatViolationDate(data.createdAt, true)}</time></dd></div>
            <div className="violation-field-full"><dt>Căn cứ pháp lý</dt><dd>{data.legalBasis || 'Chưa cập nhật'}</dd></div>
            {data.actionTaken && <div className="violation-field-full"><dt>Biện pháp xử lý</dt><dd>{data.actionTaken}</dd></div>}
            {data.resolvedAt && <div><dt>Thời gian đã giải quyết</dt><dd><time dateTime={data.resolvedAt}>{formatViolationDate(data.resolvedAt, true)}</time></dd></div>}
            {data.resolutionNote && <div className="violation-field-full"><dt>Ghi chú xử lý</dt><dd>{data.resolutionNote}</dd></div>}
          </dl>
          {allowed && !formOpen && <button ref={uploadButton} type="button" className="violation-button"
            disabled={upload.pending || upload.error?.requiresReconciliation || detail.status !== 'success' || (!!acknowledged && !serverFresh)}
            onClick={() => { setSuccess(false); setFormOpen(true); }}>Nộp ảnh minh chứng</button>}
          {allowed && formOpen && <FacilityViolationUploadForm pending={upload.pending} blocked={!!upload.error?.requiresReconciliation}
            onSubmit={upload.submit} onClose={closeForm} />}
          <FacilityViolationEvidenceList evidences={data.evidences} onRefresh={reloadDetail} />
        </> : <p role="status">Phiên đăng nhập đã thay đổi. Vui lòng mở lại chi tiết.</p>}
    </FacilitiesExcelDialogShell>
  </div>, document.body);
}
