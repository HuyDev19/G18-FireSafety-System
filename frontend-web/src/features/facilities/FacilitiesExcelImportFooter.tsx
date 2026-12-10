import { Loader2 } from 'lucide-react';

interface FacilitiesExcelImportFooterProps {
  canClose: boolean;
  showCommit: boolean;
  isCommitting: boolean;
  commitEnabled: boolean;
  completed: boolean;
  onClose: () => void;
  onCommit: () => void;
}

export function FacilitiesExcelImportFooter({
  canClose,
  showCommit,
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
