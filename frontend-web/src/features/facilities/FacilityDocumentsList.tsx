import type { DocumentListItem } from './useFacilityDocuments';
import { Eye, Trash2 } from 'lucide-react';
import { documentExpiryLabels, documentNumberFormat, documentTypeLabels, formatDocumentDate, formatDocumentFileSize } from './documents.presentation';

const mimeLabels = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' } as const;
function DateValue({ value, fallback = 'Chưa cập nhật' }: { value: string | null; fallback?: string }) {
  return value ? <time dateTime={value}>{formatDocumentDate(value)}</time> : <>{fallback}</>;
}
export function FacilityDocumentsList({ rows, onView, canDelete, mutationsDisabled, onDelete }: {
  rows: DocumentListItem[];
  onView: (id: string, trigger: HTMLButtonElement) => void;
  canDelete: boolean;
  mutationsDisabled: boolean;
  onDelete: (row: DocumentListItem, trigger: HTMLButtonElement) => void;
}) {
  return <div className="documents-table-wrap"><table className="documents-table">
    <caption className="documents-sr-only">Danh sách hồ sơ điện tử của cơ sở</caption>
    <thead><tr><th scope="col">Hồ sơ</th><th scope="col">Thời hạn</th><th scope="col">Cơ quan cấp</th>
      <th scope="col">Hiệu lực</th><th scope="col">Tệp</th>{canDelete && <th scope="col">Thao tác</th>}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id}>
      <th scope="row" className="documents-identity"><span className="documents-title">{row.title}</span>
        <span className="documents-secondary">{documentTypeLabels[row.docType]}</span>
        <span className="documents-secondary">Số văn bản: {row.docNumber?.trim() || 'Chưa cập nhật'}</span>
        <button type="button" className="documents-view-button" aria-label={'Xem chi tiết hồ sơ: ' + row.title}
          onClick={(event) => onView(row.id, event.currentTarget)}><Eye size={18} strokeWidth={1.75} aria-hidden="true" />Xem chi tiết</button>
      </th>
      <td><span className="documents-mobile-label" aria-hidden="true">Thời hạn</span>
        <dl className="documents-dates"><div><dt>Ngày cấp</dt><dd><DateValue value={row.issuedDate} /></dd></div>
          <div><dt>Hết hiệu lực</dt><dd><DateValue value={row.expiresAt} fallback={row.expiryStatus === 'NO_EXPIRY' ? 'Không thời hạn' : 'Chưa cập nhật'} /></dd></div></dl>
      </td>
      <td><span className="documents-mobile-label" aria-hidden="true">Cơ quan cấp</span>
        <span className="documents-authority">{row.issuingAuthority?.trim() || 'Chưa cập nhật'}</span></td>
      <td><span className="documents-mobile-label" aria-hidden="true">Hiệu lực</span>
        <div><span className={'documents-badge documents-expiry-' + row.expiryStatus.toLowerCase()}>{documentExpiryLabels[row.expiryStatus]}</span>
          <span className="documents-secondary">Phiên bản {documentNumberFormat.format(row.version)}</span></div></td>
      <td><span className="documents-mobile-label" aria-hidden="true">Tệp</span>
        <div className="documents-file"><span>{mimeLabels[row.mimeType]}</span><span className="documents-secondary">{formatDocumentFileSize(row.fileSize)}</span></div></td>
      {canDelete && <td><span className="documents-mobile-label" aria-hidden="true">Thao tác</span>
        <div className="documents-row-actions"><button type="button" className="documents-view-button documents-delete-button"
          disabled={mutationsDisabled} aria-label={'Xóa hồ sơ: ' + row.title}
          onClick={(event) => onDelete(row, event.currentTarget)}>
          <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />Xóa
        </button></div></td>}
    </tr>)}</tbody>
  </table></div>;
}
