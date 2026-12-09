import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, listSchedules } from '../inspections/pc03/pc03.api';
import { BUTTON, CARD } from '../inspections/pc03/constants';

const statusLabels = { PLANNED: 'Đã lên lịch', OVERDUE: 'Quá hạn', IN_PROGRESS: 'Đang thực hiện', COMPLETED: 'Hoàn thành', CANCELLED: 'Đã hủy' };

export function ScheduleManagementPage() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof listSchedules>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError('');
    listSchedules(page, controller.signal).then(response => {
      if (!controller.signal.aborted) setResult(response);
    }).catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)); });
    return () => controller.abort();
  }, [page, attempt]);

  return <main className="mx-auto max-w-4xl space-y-4 p-6">
    <h1 className="text-xl font-semibold">Lịch kiểm tra PCCC</h1>
    {error ? <div role="alert">{error} <button className={BUTTON} onClick={() => setAttempt(n => n + 1)}>Thử lại</button></div>
      : !result && <p role="status">Đang tải lịch kiểm tra…</p>}
    {result && <>
      {!result.data.length && <p>Chưa có lịch kiểm tra.</p>}
      <ul className="space-y-3">{result.data.map(s =>
        <li key={s.id} className={CARD + ' flex flex-wrap items-center justify-between gap-3'}>
          <div><h2 className="font-semibold">{s.facility.name}</h2>
            <p className="text-sm">{s.facility.code} · {new Date(s.plannedDate).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · {statusLabels[s.status]}</p>
          </div>
          {s.status !== 'CANCELLED' && <Link className="text-blue-700 underline" to={'/inspections/' + s.id}>Mở biên bản PC03</Link>}
        </li>)}</ul>
      {result.meta.totalPages > 1 && <nav aria-label="Trang lịch kiểm tra" className="flex items-center gap-3">
        <button className={BUTTON} disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
        <span>{page} / {result.meta.totalPages}</span>
        <button className={BUTTON} disabled={page >= result.meta.totalPages} onClick={() => setPage(page + 1)}>Sau</button>
      </nav>}
    </>}
  </main>;
}
