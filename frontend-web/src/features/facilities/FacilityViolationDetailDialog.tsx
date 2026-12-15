import { createPortal } from 'react-dom';
import { FacilitiesExcelDialogShell } from './FacilitiesExcelDialogShell';
import { useFacilityViolationDetail } from './useFacilityViolationDetail';
import { ViolationSeverityBadge, ViolationStatusBadge } from './FacilityViolationBadges';
import { FacilityViolationEvidenceList } from './FacilityViolationEvidenceList';
import { canRetryViolation, formatViolationDate, type ViolationFacilityContext } from './facilityViolations.presentation';
import './facilitiesExcel.css';

export function FacilityViolationDetailDialog({ facility, violationId, navigationKey, onClose }: {
  facility: ViolationFacilityContext; violationId: string; navigationKey: string; onClose: () => void;
}) {
  const { detail, refresh, retry } = useFacilityViolationDetail(facility.id, violationId, true, navigationKey);
  const data = detail.data;
  const loading = detail.status === 'loading';
  return createPortal(<div className="facility-violation-dialog">
    <FacilitiesExcelDialogShell title="Chi tiết vi phạm" description={facility.name}
      canClose busy={loading} onClose={onClose} footer={<button type="button" className="violation-button" onClick={onClose}>Đóng</button>}>
      {loading ? <div className="violation-state" role="status">Đang tải chi tiết vi phạm…</div>
        : detail.error ? <div className="violation-state" role="alert"><p>{detail.error.message}</p>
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
          <FacilityViolationEvidenceList evidences={data.evidences} onRefresh={refresh} />
        </> : <p role="status">Phiên đăng nhập đã thay đổi. Vui lòng mở lại chi tiết.</p>}
    </FacilitiesExcelDialogShell>
  </div>, document.body);
}
