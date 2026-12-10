import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuthStore } from '../../stores/useAuthStore';
import type { UserProfile } from '../../types/pccc.types';
import { InspectionForm } from './pc03/InspectionForm';
import { legacyDraft, readCache, type CachedInspection } from './pc03/pc03Cache';
import { errorMessage, getContext, isOfflineError } from './pc03/pc03.api';

const NO_OFFLINE_COPY = 'Không có mạng và thiết bị chưa có bản lưu của lịch này. Hãy mở trang này một lần khi có mạng để dùng được lúc mất mạng.';
const LOAD_TIMEOUT = 'Máy chủ phản hồi quá lâu hoặc mất mạng. Vui lòng thử lại.';
type Opened = { source: 'server' | 'cache' | 'conflict'; data: CachedInspection };

function LoadInspection({ scheduleId, user }: { scheduleId: string; user: UserProfile }) {
  const key = 'pccc:pc03:' + user.id + ':' + user.role + ':' + scheduleId;
  const [opened, setOpened] = useState<Opened | null>(() => {
    const cache = !navigator.onLine ? readCache(key) : null;
    return cache && { source: 'cache', data: cache };
  });
  const [message, setMessage] = useState(navigator.onLine ? '' : NO_OFFLINE_COPY);
  const [shortcut, setShortcut] = useState<CachedInspection | null>(null);
  const [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (opened) return;
    const cache = readCache(key);
    const retry = () => setAttempt(n => n + 1);
    if (!cache) window.addEventListener('online', retry);
    const stopListening = () => window.removeEventListener('online', retry);
    if (!navigator.onLine) {
      if (cache) setOpened({ source: 'cache', data: cache });
      else setMessage(NO_OFFLINE_COPY);
      return stopListening;
    }

    const controller = new AbortController();
    request.current = controller;
    let timedOut = false;
    let retryTimer: number | undefined;
    const shortcutTimer = cache ? window.setTimeout(() => setShortcut(cache), 3000) : undefined;
    const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, 8000);
    const clearLoadTimers = () => {
      window.clearTimeout(shortcutTimer);
      window.clearTimeout(timer);
    };
    getContext(scheduleId, controller.signal).then(context => {
      if (controller.signal.aborted) return;
      let pending = cache?.pending ?? null;
      if (!cache && !context.report && (user.role === 'ADMIN' || user.role === 'INSPECTOR')) {
        pending = legacyDraft(scheduleId, context);
      }
      if (pending && cache?.context.report?.updatedAt !== context.report?.updatedAt &&
        (context.report?.status === 'DRAFT' || context.report?.status === 'REJECTED')) {
        setOpened({ source: 'conflict', data: { context, pending } });
        return;
      }
      setOpened({ source: 'server', data: { context, pending } });
    }).catch(error => {
      if (request.current !== controller || (controller.signal.aborted && !timedOut)) return;
      setShortcut(null);
      if (timedOut || isOfflineError(error)) {
        if (cache) {
          setOpened({ source: 'cache', data: cache });
          return;
        }
        // Khởi động lại máy chủ không phát sự kiện online nếu thiết bị vẫn có mạng.
        if (navigator.onLine) retryTimer = window.setTimeout(retry, Math.min(3000 * 2 ** attempt, 30000));
        setMessage(timedOut ? LOAD_TIMEOUT : errorMessage(error) + ' Thiết bị chưa có bản lưu của lịch này.');
        return;
      }
      setMessage(errorMessage(error));
    }).finally(clearLoadTimers);
    return () => {
      request.current = null;
      controller.abort();
      clearLoadTimers();
      window.clearTimeout(retryTimer);
      stopListening();
    };
  }, [opened, key, scheduleId, user.role, attempt]);

  if (opened?.source === 'conflict') return <section className="space-y-3 p-6">
    <h1 className="font-semibold">Máy chủ có phiên bản mới hơn bản nháp trên thiết bị</h1>
    <p>Chọn bản muốn tiếp tục chỉnh sửa cho {opened.data.context.schedule.facility.name}.</p>
    <div className="flex flex-wrap gap-4">
      <button className="underline" onClick={() => setOpened({ source: 'server', data: opened.data })}>Tiếp tục bản trên thiết bị</button>
      <button className="underline" onClick={() => setOpened({ source: 'server', data: { ...opened.data, pending: null } })}>Bỏ thay đổi cục bộ và mở bản trên máy chủ</button>
    </div>
  </section>;
  if (opened) return <InspectionForm initial={opened.data} storageKey={key} role={user.role} usingCache={opened.source === 'cache'} />;
  return <section className="p-6">
    <p role="status">{message || 'Đang tải biên bản và tiêu chí kiểm tra…'}</p>
    {shortcut && <button className="mt-2 rounded-lg border border-blue-700 px-4 py-2 font-semibold text-blue-800" onClick={() => {
      request.current?.abort();
      setOpened({ source: 'cache', data: shortcut });
    }}>Mở bản lưu trên thiết bị ngay</button>}
    {message && <button className="mt-2 underline" onClick={() => { setMessage(''); setAttempt(n => n + 1); }}>Thử lại</button>}
  </section>;
}

export function InspectionExecutionPage() {
  const { scheduleId } = useParams();
  const user = useAuthStore(state => state.user);
  const valid = scheduleId && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(scheduleId);
  return <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4 px-4 py-6 sm:px-6">
    <Link className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm hover:border-blue-700 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2" to="/inspections">← Quay lại danh sách</Link>
    {valid && user ? <LoadInspection key={user.id + user.role + scheduleId} scheduleId={scheduleId} user={user} />
      : <p className="p-4">Không xác định được lịch kiểm tra.</p>}
  </div>;
}
