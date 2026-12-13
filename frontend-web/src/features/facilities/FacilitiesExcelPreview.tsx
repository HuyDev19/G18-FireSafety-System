import type { ExcelRowError, FacilityImportPreview, FacilityImportValidationSummary } from './facilitiesExcel.types';
import { facilityImportFieldLabel } from './facilitiesExcel.helpers';

const riskLabels = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao' } as const;

interface FacilitiesExcelPreviewProps {
  preview: FacilityImportPreview;
  commitErrors?: ExcelRowError[];
  commitMessage?: string;
  commitValidation?: FacilityImportValidationSummary;
}

function addressOf(row: FacilityImportPreview['validRows'][number]): string {
  return [row.address, row.ward, row.district, row.province].filter(Boolean).join(', ');
}

function ErrorTable({ errors, label }: { errors: ExcelRowError[]; label: string }) {
  if (errors.length === 0) return null;
  return (
    <div className="fac-excel-error-section">
      <h3>{label} ({errors.length} lỗi)</h3>
      <div className="fac-excel-table-scroll" role="region" aria-label={`${label}, có thể cuộn ngang`} tabIndex={0}>
        <table className="fac-excel-table fac-excel-errors-table">
          <caption className="fac-excel-sr-only">{label}</caption>
          <thead><tr><th scope="col">Dòng Excel</th><th scope="col">Trường</th><th scope="col">Nội dung</th></tr></thead>
          <tbody>{errors.map((error, index) => (
            <tr key={`${error.row}-${error.field}-${index}`}>
              <td>{error.row}</td><td>{facilityImportFieldLabel(error.field)}</td><td>{error.message}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

export function FacilitiesExcelPreview({
  preview,
  commitErrors = [],
  commitMessage,
  commitValidation,
}: FacilitiesExcelPreviewProps) {
  const hasErrors = preview.invalidCount > 0 || preview.errors.length > 0 || commitErrors.length > 0 || !!commitMessage;

  return (
    <section className="fac-excel-preview" aria-labelledby="fac-excel-preview-title">
      <h3 id="fac-excel-preview-title">Kết quả kiểm tra</h3>
      <p className={`fac-excel-preview-notice${hasErrors ? ' fac-excel-preview-notice-error' : ''}`} role="status">
        {hasErrors
          ? 'Vui lòng sửa toàn bộ lỗi trong file Excel, sau đó chọn lại file và kiểm tra dữ liệu.'
          : 'Dữ liệu hợp lệ, sẵn sàng xác nhận nhập.'}
      </p>
      <dl className="fac-excel-counts" aria-live="polite">
        <div><dt>Tổng số dòng</dt><dd>{preview.totalRows}</dd></div>
        <div><dt>Dòng hợp lệ</dt><dd>{preview.validCount}</dd></div>
        <div><dt>Dòng không hợp lệ</dt><dd>{preview.invalidCount}</dd></div>
        <div><dt>Số lỗi</dt><dd>{preview.errors.length}</dd></div>
      </dl>

      {preview.validRows.length > 0 && (
        <div className="fac-excel-valid-section">
          <h4>Dữ liệu hợp lệ ({preview.validRows.length})</h4>
          <div className="fac-excel-table-scroll" role="region" aria-label="Dữ liệu hợp lệ, có thể cuộn ngang" tabIndex={0}>
            <table className="fac-excel-table">
              <caption className="fac-excel-sr-only">Xem trước dữ liệu cơ sở hợp lệ</caption>
              <colgroup><col style={{ width: '6%' }} /><col style={{ width: '13%' }} /><col style={{ width: '24%' }} /><col style={{ width: '18%' }} /><col style={{ width: '24%' }} /><col style={{ width: '15%' }} /></colgroup>
              <thead><tr>
                <th scope="col">Dòng</th><th scope="col">Mã cơ sở</th><th scope="col">Tên cơ sở</th>
                <th scope="col">Loại hình</th><th scope="col">Địa chỉ</th><th scope="col">Rủi ro dự kiến</th>
              </tr></thead>
              <tbody>{preview.validRows.map((row) => (
                <tr key={row.row}>
                  <td>{row.row}</td>
                  <td>{row.code ?? 'Tự sinh sau khi nhập'}</td>
                  <td>{row.name}</td>
                  <td>{row.facilityTypeName}</td>
                  <td>{addressOf(row)}</td>
                  <td><div className="fac-excel-risk"><strong>{row.predictedRiskScore}/100</strong><span className={`facilities-badge facilities-risk-${row.predictedRiskLevel.toLowerCase()}`}><span aria-hidden="true" />{riskLabels[row.predictedRiskLevel]}</span></div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}

      {preview.errors.length > 0 && (
        <ErrorTable errors={preview.errors} label="Lỗi cần sửa" />
      )}
      {commitMessage && (
        <p className="fac-excel-inline-error" role="alert">{commitMessage}</p>
      )}
      {commitValidation && (
        <p className="fac-excel-inline-error">
          Kết quả mới từ máy chủ: {commitValidation.totalRows} dòng, {commitValidation.validCount} hợp lệ,
          {' '}{commitValidation.invalidCount} không hợp lệ.
        </p>
      )}
      <ErrorTable errors={commitErrors} label="Lỗi khi xác nhận" />
    </section>
  );
}
