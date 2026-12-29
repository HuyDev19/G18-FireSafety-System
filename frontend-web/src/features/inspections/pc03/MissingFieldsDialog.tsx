import { useEffect, useRef } from 'react';
import { BUTTON } from './constants';
import type { MissingField } from './submitChecks';

export function MissingFieldsDialog({ fields, close }: { fields: MissingField[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = dialog.current; d?.showModal(); return () => d?.close(); }, []);

  function goTo(id: string) {
    // Đóng trước để trình duyệt trả focus về nút Nộp, sau đó mới chuyển focus sang ô cần nhập.
    dialog.current?.close();
    close();
    const input = document.getElementById(id);
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: 'center' });
  }

  // !m-auto: khung cha dùng space-y nên phải ép lề để cửa sổ nằm chính giữa màn hình.
  return <dialog ref={dialog} aria-labelledby="pc03-missing" onCancel={e => { e.preventDefault(); close(); }}
    className="!m-auto max-h-[85vh] w-[min(94vw,40rem)] overflow-y-auto rounded-xl border border-red-300 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50 sm:p-6">
    <h2 id="pc03-missing" className="text-xl font-semibold text-red-800">Chưa nộp được: còn {fields.length} mục cần nhập</h2>
    <p className="mt-2 text-sm">Bấm vào từng mục để đến ô cần nhập. Nếu không có nội dung, hãy ghi rõ “Không có” để bản in PC03 không bị bỏ trống.</p>
    <ul className="mt-3 list-disc space-y-2 rounded-lg bg-red-50 py-3 pl-8 pr-3 text-sm text-red-900">{fields.map(({ id, label }) => <li key={id}>
      <button type="button" className="text-left font-semibold underline" onClick={() => goTo(id)}>{label}</button>
    </li>)}</ul>
    <div className="mt-5 flex justify-end gap-2">
      <button type="button" className={BUTTON} onClick={close}>Đóng</button>
      <button type="button" className={BUTTON + ' bg-blue-700 text-white'} onClick={() => goTo(fields[0].id)}>Nhập ngay</button>
    </div>
  </dialog>;
}
