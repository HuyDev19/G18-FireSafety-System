import { useEffect, useRef } from 'react';
import type { ChangeEvent } from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import type { ExcelRowError, FacilityImportPreview, FacilityImportValidationSummary } from './facilitiesExcel.types';
import { FacilitiesExcelPreview } from './FacilitiesExcelPreview';

export type FacilitiesExcelOperation = 'download' | 'preview' | 'commit' | null;

interface FacilitiesExcelFileStageProps {
  fileInputId: string;
  selectedFile: File | null;
  fileError: string | null;
  downloadError: string | null;
  notice: string | null;
  operation: FacilitiesExcelOperation;
  preview: FacilityImportPreview | null;
  commitErrors: ExcelRowError[];
  commitErrorMessage: string | null;
  commitValidation?: FacilityImportValidationSummary;
  onDownload: () => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

function fileSize(size: number): string {
  if (size < 1024) return `${size} byte`;
  if (size < 1024 * 1024) return `${(size / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} KB`;
  return `${(size / (1024 * 1024)).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} MB`;
}

export function FacilitiesExcelFileStage({
  fileInputId,
  selectedFile,
  fileError,
  downloadError,
  notice,
  operation,
  preview,
  commitErrors,
  commitErrorMessage,
  commitValidation,
  onDownload,
  onFileChange,
}: FacilitiesExcelFileStageProps) {
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (preview) previewRef.current?.focus({ preventScroll: true });
  }, [preview]);

  return (
    <>
      <div className="fac-excel-file-section">
        {!preview && (
          <>
            <p className="fac-excel-instructions">
              Tải file mẫu và xóa dòng minh họa trước khi nhập dữ liệu.
            </p>
            <button type="button" className="fac-excel-button fac-excel-template-button"
              onClick={onDownload} disabled={operation !== null}>
              {operation === 'download' ? <Loader2 className="fac-excel-spinner" size={17} aria-hidden="true" />
                : <Download size={17} aria-hidden="true" />}
              {operation === 'download' ? 'Đang tải mẫu…' : 'Tải file Excel mẫu'}
            </button>
            {downloadError && <p className="fac-excel-error" role="alert">{downloadError}</p>}
          </>
        )}
        <label htmlFor={fileInputId}>File Excel<span aria-hidden="true"> *</span></label>
        <div className="fac-excel-file-picker">
          <div className="fac-excel-file-control">
            <input id={fileInputId} type="file" required
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={onFileChange} disabled={operation === 'commit'} aria-invalid={!!fileError}
              aria-describedby={`${fileError ? `${fileInputId}-error ` : ''}${fileInputId}-help`}
              data-dialog-autofocus />
            <span aria-hidden="true" className="fac-excel-button">{selectedFile ? 'Chọn file khác' : 'Chọn file Excel'}</span>
          </div>
          {selectedFile && <p className="fac-excel-file-meta"><FileSpreadsheet size={16} aria-hidden="true" />
            <span><strong>{selectedFile.name}</strong><span>{fileSize(selectedFile.size)}</span></span></p>}
        </div>
        {fileError && <p id={`${fileInputId}-error`} className="fac-excel-error" role="alert">{fileError}</p>}
        <p id={`${fileInputId}-help`} className="fac-excel-help">Định dạng .xlsx · Tối đa 5 MB · Tối đa 500 cơ sở/lần nhập.</p>
        {notice && <p className="fac-excel-error" role="alert">{notice}</p>}
      </div>
      {preview && (
        <div ref={previewRef} tabIndex={-1} className="fac-excel-preview-result" aria-label="Kết quả kiểm tra dữ liệu">
          <FacilitiesExcelPreview preview={preview} commitErrors={commitErrors}
            commitMessage={commitErrorMessage ?? undefined} commitValidation={commitValidation} />
        </div>
      )}
    </>
  );
}
