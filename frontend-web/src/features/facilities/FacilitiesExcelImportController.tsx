import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { FacilitiesExcelImportDialog } from './FacilitiesExcelImportDialog';

type ListStatus = 'loading' | 'success' | 'error' | 'canceled';
type NoticeKind = 'refreshing' | 'success' | 'refresh-error' | 'uncertain' | 'uncertain-refresh-error';

interface FacilitiesExcelImportControllerProps {
  open: boolean;
  onClose: () => void;
  listAttempt: number;
  listStatus: ListStatus;
  validRiskFilter: boolean;
  retryList: () => void;
}

export function FacilitiesExcelImportController({
  open,
  onClose,
  listAttempt,
  listStatus,
  validRiskFilter,
  retryList,
}: FacilitiesExcelImportControllerProps) {
  const [notice, setNotice] = useState<{ kind: NoticeKind; message: string } | null>(null);
  const [refreshTarget, setRefreshTarget] = useState<number | null>(null);

  function refreshAfterImport(message: string, uncertain: boolean): void {
    if (!validRiskFilter) {
      setRefreshTarget(null);
      setNotice({
        kind: uncertain ? 'uncertain-refresh-error' : 'refresh-error',
        message: `${message} Bộ lọc rủi ro hiện không hợp lệ; hãy sửa bộ lọc rồi kiểm tra lại danh sách.`,
      });
      return;
    }
    setRefreshTarget(listAttempt + 1);
    setNotice({ kind: uncertain ? 'uncertain' : 'refreshing', message });
    retryList();
  }

  useEffect(() => {
    if (refreshTarget === null || listAttempt !== refreshTarget || listStatus === 'loading') return;
    if (listStatus === 'success') {
      setNotice((current) => current?.kind === 'uncertain'
        ? { kind: 'uncertain', message: 'Danh sách đã được tải lại. Kết quả nhập chưa xác định; hãy kiểm tra dữ liệu trước khi gửi lại file.' }
        : { kind: 'success', message: current?.message.replace('đang được làm mới', 'đã được làm mới') ?? 'Danh sách cơ sở đã được làm mới.' });
    } else {
      setNotice((current) => current?.kind === 'uncertain'
        ? { kind: 'uncertain-refresh-error', message: 'Không thể làm mới danh sách. Kết quả nhập chưa xác định; hãy tải lại danh sách và kiểm tra dữ liệu trước khi gửi lại file.' }
        : { kind: 'refresh-error', message: 'Đã nhập cơ sở nhưng không thể làm mới danh sách. Tải lại danh sách để xem kết quả; không gửi lại file.' });
    }
    setRefreshTarget(null);
  }, [listAttempt, listStatus, refreshTarget]);

  function retryExcelList(): void {
    if (!validRiskFilter) {
      setNotice({ kind: 'refresh-error', message: 'Sửa bộ lọc rủi ro không hợp lệ trước khi tải lại danh sách.' });
      return;
    }
    const uncertain = notice?.kind === 'uncertain-refresh-error' || notice?.kind === 'uncertain';
    setRefreshTarget(listAttempt + 1);
    setNotice({
      kind: uncertain ? 'uncertain' : 'refreshing',
      message: uncertain ? 'Đang tải lại danh sách để kiểm tra kết quả nhập…' : 'Đang tải lại danh sách cơ sở…',
    });
    retryList();
  }

  return (
    <>
      {notice && (
        <div className={`facilities-excel-notice facilities-excel-notice-${notice.kind}`}
          role={notice.kind === 'refresh-error' || notice.kind === 'uncertain-refresh-error' ? 'alert' : 'status'}
          aria-live={notice.kind === 'refresh-error' || notice.kind === 'uncertain-refresh-error' ? 'assertive' : 'polite'}>
          <p>{notice.message}</p>
          {(notice.kind === 'refresh-error' || notice.kind === 'uncertain-refresh-error') && (
            <button type="button" className="facilities-text-button" onClick={retryExcelList}>Tải lại danh sách</button>
          )}
          <button type="button" className="facilities-excel-notice-close" aria-label="Đóng thông báo"
            onClick={() => setNotice(null)}><X size={17} aria-hidden="true" /></button>
        </div>
      )}
      {open && (
        <FacilitiesExcelImportDialog
          onClose={onClose}
          onImportComplete={(count) => refreshAfterImport(
            `Đã nhập ${new Intl.NumberFormat('vi-VN').format(count)} cơ sở. Danh sách đang được làm mới.`,
            false,
          )}
          onImportOutcomeUnknown={() => refreshAfterImport(
            'Kết quả nhập chưa xác định. Danh sách cơ sở đang được làm mới; hãy kiểm tra dữ liệu trước khi gửi lại file.',
            true,
          )}
        />
      )}
    </>
  );
}
