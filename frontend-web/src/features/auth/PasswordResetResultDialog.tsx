import { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { ModalShell } from './UserManagementModals';
import { isManagementSessionCurrent } from './userManagementSession';
import type { PasswordResetResult } from './usePasswordReset';

export function PasswordResetResultDialog({ result, onClose, operation = 'reset' }: {
  result: PasswordResetResult;
  operation?: 'reset' | 'provision';
  onClose: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const copying = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const copy = async () => {
    if (!result.password || copying.current || !isManagementSessionCurrent(result.session)) return;
    copying.current = true;
    setCopyStatus('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(result.password);
      if (active.current && isManagementSessionCurrent(result.session)) setCopyStatus('Đã sao chép mật khẩu tạm thời.');
    } catch {
      if (active.current && isManagementSessionCurrent(result.session)) {
        setCopyStatus('Không thể sao chép. Vui lòng chọn và sao chép mật khẩu thủ công.');
      }
    } finally { copying.current = false; }
  };
  return (
    <ModalShell title={operation === 'provision' ? 'Kết quả cấp tài khoản chủ cơ sở' : 'Kết quả đặt lại mật khẩu'} description={result.fullName} onClose={onClose} returnFocus={result.returnFocus}>
      <div className="users-reset-result">
        {result.password ? <>
          <p className="body-copy">{operation === 'provision'
            ? 'Đã cấp tài khoản chủ cơ sở. Chủ cơ sở phải đổi mật khẩu tạm thời khi đăng nhập lần đầu.'
            : 'Đã đặt lại mật khẩu. Người dùng phải đổi mật khẩu tạm thời khi đăng nhập.'}</p>
          <label htmlFor="users-temporary-password" className="form-label">Mật khẩu tạm thời</label>
          <div className="users-reset-password-row">
            <input id="users-temporary-password" className="field-control" readOnly
              value={result.password} autoComplete="off" spellCheck={false} />
            <button type="button" className="button-secondary" onClick={() => void copy()}
              aria-label="Sao chép mật khẩu tạm thời"><Copy size={18} aria-hidden="true" /></button>
          </div>
          <p className="caption-copy">Chỉ hiển thị trong cửa sổ này. Hãy chuyển mật khẩu qua kênh an toàn trước khi đóng.</p>
          <p className="users-reset-copy-status caption-copy" role="status" aria-live="polite">{copyStatus}</p>
        </> : <p role="alert" className="body-copy">
          Yêu cầu đã được tiếp nhận nhưng chưa thể xác nhận mật khẩu tạm thời hợp lệ.{" "}
          {operation === 'provision'
            ? 'Tài khoản có thể đã được cấp. Hãy xác minh với quản trị viên trước khi thực hiện lại.'
            : 'Mật khẩu có thể đã được đặt lại. Hãy xác minh với quản trị viên trước khi thực hiện lại.'}
        </p>}
        <div className="users-reset-footer"><button type="button" className="button-primary" onClick={onClose}>Đóng</button></div>
      </div>
    </ModalShell>
  );
}
