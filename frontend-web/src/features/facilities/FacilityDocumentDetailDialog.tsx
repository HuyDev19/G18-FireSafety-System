import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Download } from 'lucide-react';
import { FacilitiesExcelDialogShell } from './FacilitiesExcelDialogShell';
import { FacilityDocumentPreview } from './FacilityDocumentPreview';
import { useDocumentDetail } from './useDocumentDetail';
import { useDocumentDownload } from './useDocumentDownload';
import { currentSession, useDocumentsSession } from './useFacilityDocuments';
import { canRetryDocuments, documentExpiryLabels, documentTypeLabels, formatDocumentDate, formatDocumentFileSize } from './documents.presentation';
import './facilitiesExcel.css';
import './facility-documents-detail.css';

export function FacilityDocumentDetailDialog({ facilityId, documentId, onClose }: {
  facilityId: string; documentId: string; onClose: () => void;
}) {
  const session = useDocumentsSession(), original = useRef(session);
  const root = useRef<HTMLDivElement>(null);
  const detail = useDocumentDetail(facilityId, documentId);
  function focusClose() { root.current?.querySelector<HTMLButtonElement>('[aria-label="Đóng hộp thoại"]')?.focus({ preventScroll: true }); }
  const download = useDocumentDownload(facilityId, documentId, (error) => { focusClose(); detail.deny(error); }, !!detail.data && !detail.loading);
  function refresh() { focusClose(); detail.retry(); }
  if (session !== original.current || !currentSession(original.current)) return null;
  const data = detail.data;
  return createPortal(<div ref={root} className="facility-document-dialog">
    <FacilitiesExcelDialogShell title="Chi tiết hồ sơ điện tử" description="Thông tin hồ sơ và tệp đính kèm."
      canClose busy={detail.loading} onClose={onClose} footer={<>
        <button type="button" className="documents-button" onClick={onClose}>Đóng</button>
        {data && <button type="button" className="documents-button documents-button-primary" aria-disabled={download.pending}
          onClick={() => { if (!download.pending) void download.download(); }}>
          <Download size={18} strokeWidth={1.75} aria-hidden="true" />{download.pending ? 'Đang chuẩn bị tệp…' : 'Tải xuống'}</button>}
      </>}>
      {detail.loading ? <p className="documents-detail-state" role="status">Đang tải chi tiết hồ sơ…</p>
        : detail.error ? <div className="documents-detail-state" role="alert"><p>{detail.error.message}</p>
          {canRetryDocuments(detail.error.code) && <button type="button" className="documents-button" onClick={refresh}>Thử lại chi tiết</button>}</div>
        : data ? <>
          <h3 className="documents-detail-title">{data.title}</h3>
          <p className="documents-detail-type">{documentTypeLabels[data.docType]}</p>
          <dl className="documents-detail-fields">
            <div><dt>Số văn bản</dt><dd>{data.docNumber?.trim() || 'Chưa cập nhật'}</dd></div>
            <div><dt>Cơ quan cấp</dt><dd>{data.issuingAuthority?.trim() || 'Chưa cập nhật'}</dd></div>
            <div><dt>Ngày cấp</dt><dd><time dateTime={data.issuedDate}>{formatDocumentDate(data.issuedDate)}</time></dd></div>
            <div><dt>Ngày hết hiệu lực</dt><dd>{data.expiresAt ? <time dateTime={data.expiresAt}>{formatDocumentDate(data.expiresAt)}</time>
              : data.expiryStatus === 'NO_EXPIRY' ? 'Không thời hạn' : 'Chưa cập nhật'}</dd></div>
            <div><dt>Hiệu lực</dt><dd><span className={'documents-badge documents-expiry-' + data.expiryStatus.toLowerCase()}>{documentExpiryLabels[data.expiryStatus]}</span></dd></div>
            <div><dt>Phiên bản</dt><dd>{data.version}</dd></div>
            <div><dt>Loại tệp</dt><dd>{{ 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' }[data.mimeType]}</dd></div>
            <div><dt>Dung lượng</dt><dd>{formatDocumentFileSize(data.fileSize)}</dd></div>
          </dl>
          <FacilityDocumentPreview title={data.title} mimeType={data.mimeType} media={detail.media} mediaError={detail.mediaError} onRefresh={refresh} />
        </> : <p role="status">Không còn thông tin hồ sơ để hiển thị.</p>}
      {download.pending && <p role="status">Đang chuẩn bị tệp tải xuống…</p>}
      {download.error && <p className="documents-detail-error" role="alert">{download.error}</p>}
      {download.message && <p role="status">{download.message}</p>}
    </FacilitiesExcelDialogShell>
  </div>, document.body);
}
