import { Loader2 } from 'lucide-react';

interface FacilitiesExcelImportFooterProps {
  canClose: boolean;
  showCommit: boolean;
  showPreview: boolean;
  isChecking: boolean;
  previewEnabled: boolean;
  onPreview: () => void;
  isCommitting: boolean;
  commitEnabled: boolean;
  completed: boolean;
  onClose: () => void;
  onCommit: () => void;
}

export function FacilitiesExcelImportFooter({
  canClose,
  showCommit,
  showPreview,
  isChecking,
  previewEnabled,
  onPreview,
  isCommitting,
  commitEnabled,
  completed,
  onClose,
  onCommit,
}: FacilitiesExcelImportFooterProps) {
  return (
    <>
      <button type="button" className="fac-excel-button" onClick={onClose} disabled={!canClose}>
        {completed ? 'Đóng' : 'Hủy'}
      </button>
      {showPreview && (
        <button type="button" className="fac-excel-button fac-excel-primary" onClick={onPreview}
          disabled={!previewEnabled}>
          {isChecking && <Loader2 className="fac-excel-spinner" size={17} aria-hidden="true" />}
          {isChecking ? 'Đang kiểm tra…' : 'Kiểm tra dữ liệu'}
        </button>
      )}
      {showCommit && (
        <button type="button" className="fac-excel-button fac-excel-primary" onClick={onCommit}
          disabled={!commitEnabled || !canClose}>
          {isCommitting ? <Loader2 className="fac-excel-spinner" size={17} aria-hidden="true" /> : null}
          {isCommitting ? 'Đang nhập…' : 'Xác nhận nhập'}
        </button>
      )}
    </>
  );
}
