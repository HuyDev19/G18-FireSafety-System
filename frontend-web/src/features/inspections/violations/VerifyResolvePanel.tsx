import axios from 'axios';
import { useRef, useState } from 'react';
import { button, field, Modal, primary } from './Controls';
import { errorText, verify } from './violations.api';
import type { Decision, RiskChange, ViolationDetail } from './violations.types';

export function VerifyResolvePanel({ item, onResult, onStale, setBusy }: {
  item: ViolationDetail; onResult: (risk: RiskChange | null) => void;
  onStale: (message: string) => void; setBusy: (sending: boolean) => void;
}) {
  const [decision, setDecision] = useState<Decision>();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const rejecting = decision === 'REJECTED';
  function choose(value: Decision) {
    setDecision(value); setNote(''); setError('');
  }
  async function submit() {
    if (!decision || lock.current || (rejecting && !note.trim()) || note.length > 1000) return;
    lock.current = true; setSending(true); setBusy(true);
    try {
      const risk = await verify(item.id, decision, note.trim() || undefined);
      setDecision(undefined);
      onResult(risk);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 400) {
        setDecision(undefined);
        onStale('Hồ sơ có thể đã được xử lý hoặc không còn ở trạng thái Chờ nghiệm thu. Vui lòng kiểm tra trạng thái vừa tải lại.');
      } else setError(errorText(err));
    } finally {
      lock.current = false; setSending(false); setBusy(false);
    }
  }
  return <div className="flex flex-wrap gap-2">
    <button className={primary} onClick={() => choose('APPROVED')}>Xác nhận nghiệm thu (Đạt)</button>
    <button className={button} onClick={() => choose('REJECTED')}>Từ chối (Yêu cầu khắc phục lại)</button>
    {decision && <Modal title={rejecting ? 'Yêu cầu khắc phục lại' : 'Xác nhận nghiệm thu'} busy={sending} onClose={() => setDecision(undefined)}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <p>{rejecting ? 'Nêu nội dung cần bổ sung để chủ cơ sở có thể báo cáo lại.' : 'Xác nhận cơ sở đã khắc phục đạt yêu cầu?'}</p>
        {!rejecting && !item.evidences.some(e => e.uploadedByRole === 'OWNER') && <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-950">
          {item.evidences.length ? 'Hồ sơ chỉ có ảnh của cán bộ. Chưa có ảnh do chủ cơ sở nộp.' : 'Hồ sơ chưa có ảnh minh chứng.'} Vui lòng kiểm tra trước khi nghiệm thu.
        </p>}
        <label className="block text-sm font-medium">{rejecting ? 'Lý do từ chối (bắt buộc)' : 'Ghi chú nghiệm thu (tùy chọn)'}
          <textarea className={field} value={note} maxLength={1000} disabled={sending} onChange={e => setNote(e.target.value)} rows={3} /></label>
        <p className="text-right text-xs">{note.length}/1000 ký tự</p>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button type="submit" className={primary} disabled={sending || (rejecting && !note.trim())}>
          {sending ? 'Đang gửi…' : rejecting ? 'Gửi yêu cầu khắc phục lại' : 'Xác nhận đạt'}</button>
      </form>
    </Modal>}
  </div>;
}
