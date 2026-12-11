import { ScheduleSelect } from './ScheduleSelect';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, RefreshCw, Plus } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../../stores/useAuthStore';
import { isScheduleDate, isScheduleRangeValid } from './scheduleDates';
import { ScheduleFilters, type ScheduleFilterValues } from './ScheduleFilters';
import { ScheduleList } from './ScheduleList';
import { isInspectionType, isScheduleStatus, scheduleNumberFormat } from './schedules.presentation';
import { SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE, type SchedulesQuery } from './schedules.types';
import { useSchedules } from './useSchedules';
import { ScheduleCalendar } from './ScheduleCalendar';
import { isCalendarAnchor, scheduleToday, getScheduleDays, scheduleQueryDay, formatScheduleDate } from './scheduleDates';
import { CreateScheduleModal, canCreateSchedule, type ScheduleCreationSession } from './CreateScheduleModal';
import type { CreatedSchedule } from './schedules.types';
import { ScheduleActionsContext } from './ScheduleActions';
import { UpdateScheduleModal } from './UpdateScheduleModal';
import { canUpdateSchedule, type ScheduleAction } from './schedulePermissions';
import type { Schedule } from './schedules.types';
import { hasAuthenticatedSession } from '../auth/authRouting';
import './schedules.css';

function positive(value: string | null, fallback: number, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = value && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= maximum ? parsed : fallback;
}
function readFilters(params: URLSearchParams) {
  const status = params.get('status') ?? '', fromDate = params.get('fromDate') ?? '', toDate = params.get('toDate') ?? '';
  const inspectionType = params.get('inspectionType') ?? '';
  const duplicate = ['inspectionType', 'status', 'fromDate', 'toDate', 'page', 'limit'].some((key) => params.getAll(key).length > 1);
  const validStatus = !status || isScheduleStatus(status);
  const validType = !inspectionType || isInspectionType(inspectionType);
  const validDates = (!fromDate || isScheduleDate(fromDate)) && (!toDate || isScheduleDate(toDate));
  const error = duplicate ? 'Bộ lọc trên đường dẫn bị lặp. Vui lòng đặt lại bộ lọc.'
    : !validStatus ? 'Trạng thái trên đường dẫn không hợp lệ. Vui lòng chọn lại.'
    : !validType ? 'Loại kiểm tra trên đường dẫn không hợp lệ. Vui lòng chọn lại.'
    : inspectionType && !SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE ? 'Bộ lọc loại kiểm tra chưa khả dụng. Vui lòng đặt lại bộ lọc.'
    : !validDates ? 'Ngày trên đường dẫn không hợp lệ. Vui lòng chọn lại hoặc đặt lại bộ lọc.'
    : !isScheduleRangeValid(fromDate, toDate) ? 'Từ ngày không được sau Đến ngày.' : null;
  const query: SchedulesQuery = {
    page: positive(params.get('page'), 1), limit: positive(params.get('limit'), 20, 100),
    ...(isInspectionType(inspectionType) ? { inspectionType } : {}),
    ...(isScheduleStatus(status) ? { status } : {}), ...(fromDate ? { fromDate } : {}), ...(toDate ? { toDate } : {}),
  };
  return { query, error, status, inspectionType, fromDate, toDate };
}

export function ScheduleManagementPage() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token), mfa = useAuthStore((state) => state.isMfaAuthenticated);
  const [creation, setCreation] = useState<ScheduleCreationSession | null>(null);
  const [update, setUpdate] = useState<{ schedule: Schedule; action: ScheduleAction; session: ScheduleCreationSession; navigationKey: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<{ user: typeof user; token: typeof token; mfa: boolean; text: string } | null>(null);
  const canCreate = canCreateSchedule({ user, token, isMfaAuthenticated: mfa });
  const creationCurrent = creation && creation.user === user && creation.token === token && creation.isMfaAuthenticated === mfa && canCreate;
  useEffect(() => { setCreation(null); setUpdate(null); setNotice(null); }, [user, token, mfa]);
  const resultsRef = useRef<HTMLDivElement>(null);
  const focusResults = useRef(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  useEffect(() => { setUpdate(null); }, [location.key]);
  const rawView = searchParams.get('view');
  const view = rawView === 'month' || rawView === 'week' ? rawView : 'list';
  const rawAnchor = searchParams.get('date') ?? '';
  const anchorDate = isCalendarAnchor(rawAnchor) ? rawAnchor : scheduleToday();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const { query } = filters;
  const { resource, retry, authorized } = useSchedules(query, !filters.error && view === 'list', `${location.key}:${revision}`);
  const result = !filters.error && authorized && view === 'list' ? resource.data : null;
  const targetPage = result ? Math.max(1, Math.min(result.meta.page, result.meta.totalPages)) : query.page ?? 1;
  const correctingPage = !!result && query.page !== targetPage;
  const data = correctingPage ? null : result;
  const loading = !filters.error && authorized && (correctingPage || resource.status === 'loading');
  const error = filters.error || !authorized ? null : resource.error;
  const filtered = !!(filters.status || filters.inspectionType || filters.fromDate || filters.toDate);
  const canReset = filtered || !!filters.error;

  useEffect(() => {
    const previous = document.title;
    document.title = 'Quản lý lịch kiểm tra | QUẢN LÝ CƠ SỞ PCCC';
    return () => { if (document.title === 'Quản lý lịch kiểm tra | QUẢN LÝ CƠ SỞ PCCC') document.title = previous; };
  }, []);
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    let changed = false;
    for (const [key, value] of [['page', correctingPage ? targetPage : query.page], ['limit', query.limit]] as const) {
      if ((key === 'page' && correctingPage) || (next.has(key) && next.get(key) !== String(value))) {
        if (key === 'page' && value === 1) next.delete(key); else next.set(key, String(value));
        changed = true;
      }
    }
    if (changed) setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, query.page, query.limit, correctingPage, targetPage]);

  // Pagination/retry replace their initiating controls while loading. Restore focus to the new result.
  useEffect(() => { focusResults.current = false; }, [user]);
  useEffect(() => {
    if (focusResults.current && !loading && (data || error)) {
      focusResults.current = false;
      resultsRef.current?.focus();
    }
  }, [loading, data, error]);

  function changeFilters(patch: Partial<ScheduleFilterValues>) {
    focusResults.current = false;
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const key of ['status', 'inspectionType', 'fromDate', 'toDate'] as const) {
        const value = patch[key];
        if (value !== undefined) { if (value) next.set(key, value); else next.delete(key); }
      }
      next.delete('page');
      return next;
    });
  }
  function resetFilters() {
    focusResults.current = false;
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const key of ['status', 'inspectionType', 'fromDate', 'toDate', 'page']) next.delete(key);
      // A reset also recovers duplicate/invalid pagination parameters from an edited URL.
      if (next.getAll('limit').length > 1) next.set('limit', String(query.limit));
      return next;
    });
  }
  function changePage(page: number) {
    focusResults.current = true;
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (page > 1) next.set('page', String(page)); else next.delete('page');
      return next;
    });
  }
  function created(schedule: CreatedSchedule) {
    setCreation(null); setRevision((value) => value + 1);
    const day = scheduleQueryDay(schedule.plannedDate) ?? '';
    const outside = !!filters.error || (query.status && query.status !== schedule.status) || (query.inspectionType && query.inspectionType !== schedule.inspectionType)
      || (query.fromDate && day < query.fromDate) || (query.toDate && day > query.toDate)
      || (view !== 'list' && !getScheduleDays(anchorDate, view).includes(day));
    const text = `Đã tạo lịch kiểm tra ngày ${formatScheduleDate(schedule.plannedDate)}. ${outside ? 'Lịch mới nằm ngoài bộ lọc hoặc khoảng đang xem.' : 'Đang tải lại kết quả theo bộ lọc hiện tại.'} Máy chủ gợi ý chu kỳ ${schedule.recurrenceMonths} tháng, ngày tiếp theo ${formatScheduleDate(schedule.suggestedNextDate)}.`;
    setNotice({ user, token, mfa, text });
  }
  function closeCreation(uncertain: boolean) {
    setCreation(null);
    if (uncertain) {
      setRevision((value) => value + 1);
      setNotice({ user, token, mfa, text: 'Chưa xác nhận kết quả tạo lịch. Đang tải lại danh sách; hãy kiểm tra trước khi thử tạo lại.' });
    }
  }
  function openUpdate(schedule: Schedule, action: ScheduleAction) {
    const current = useAuthStore.getState();
    if (!hasAuthenticatedSession(current) || !canUpdateSchedule(schedule, action, current.user)) return;
    setCreation(null);
    setUpdate({ schedule, action, session: { user: current.user, token: current.token, isMfaAuthenticated: current.isMfaAuthenticated }, navigationKey: location.key });
  }
  function updated(schedule: Schedule, action: ScheduleAction) {
    setUpdate(null); setRevision((value) => value + 1);
    setNotice({ user, token, mfa, text: action === 'cancel' ? 'Đã hủy lịch. Đang tải lại theo bộ lọc hiện tại.'
      : action === 'start' ? 'Đã chuyển lịch sang Đang kiểm tra. Đang tải lại dữ liệu.'
      : `Đã dời lịch sang ngày ${formatScheduleDate(schedule.plannedDate)}. Đang tải lại theo bộ lọc hiện tại.` });
  }
  function closeUpdate(refresh: boolean) {
    setUpdate(null);
    if (refresh) {
      setRevision((value) => value + 1);
      setNotice({ user, token, mfa, text: 'Cần kiểm tra lại lịch trước khi gửi yêu cầu khác. Đang tải lại dữ liệu.' });
    }
  }
  const updateCurrent = update && update.navigationKey === location.key && update.session.user === user && update.session.token === token
    && update.session.isMfaAuthenticated === mfa && hasAuthenticatedSession({ user, token, isMfaAuthenticated: mfa }) && canUpdateSchedule(update.schedule, update.action, user);
  const rowStart = data?.data.length ? (data.meta.page - 1) * data.meta.limit + 1 : 0;
  const rowEnd = data?.data.length ? rowStart + data.data.length - 1 : 0;
  const retryable = error && !['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN'].includes(error.code);

  return (
    <ScheduleActionsContext.Provider value={{ actor: authorized ? user : null, onAction: openUpdate }}>
    <section className="schedules-page" aria-labelledby="schedules-title">
      <header className="schedules-page-heading">
        <div><h1 id="schedules-title" tabIndex={-1}>Quản lý lịch kiểm tra</h1>
          <p>{user?.role === 'INSPECTOR' ? 'Theo dõi lịch được phân công và tiến độ kiểm tra tại các cơ sở.' : 'Theo dõi kế hoạch và tiến độ kiểm tra PCCC trong phạm vi quản lý.'}</p>
        </div>
        <div className="schedules-heading-actions">{canCreate && <button type="button" className="schedules-button schedules-primary" onClick={() => { const current = useAuthStore.getState(); if (canCreateSchedule(current)) { setUpdate(null); setCreation({ user: current.user, token: current.token, isMfaAuthenticated: current.isMfaAuthenticated }); } }}><Plus size={18} aria-hidden="true" />Tạo lịch kiểm tra</button>}
        {data && <p className="schedules-total"><strong>{scheduleNumberFormat.format(data.meta.total)}</strong> lịch{filtered ? ' phù hợp' : ' trong phạm vi truy cập'}</p>}
        </div>
      </header>
      {notice && notice.user === user && notice.token === token && notice.mfa === mfa && <p className="schedules-notice" role="status">{notice.text}</p>}
      {creationCurrent && <CreateScheduleModal session={creation} onClose={closeCreation} onCreated={created} />}
      {updateCurrent && <UpdateScheduleModal schedule={update.schedule} action={update.action} session={update.session} onClose={closeUpdate} onUpdated={updated} />}
      <div className="schedules-panel">
        <div className="schedules-view-switcher" role="group" aria-label="Chế độ hiển thị lịch kiểm tra">
          {(['list', 'month', 'week'] as const).map((value) => <button type="button" className="schedules-button" key={value} aria-pressed={view === value} onClick={() => setSearchParams((previous) => {
            const next = new URLSearchParams(previous); if (value === 'list') next.delete('view'); else next.set('view', value); return next;
          })}>{value === 'list' ? 'Danh sách' : value === 'month' ? 'Lịch tháng' : 'Lịch tuần'}</button>)}
        </div>
        <ScheduleFilters inspectionType={filters.inspectionType} status={filters.status} fromDate={filters.fromDate} toDate={filters.toDate}
          error={filters.error} canReset={canReset} onChange={changeFilters} onReset={resetFilters} />
        {view !== 'list' ? <ScheduleCalendar view={view} anchorDate={anchorDate} filters={query} filterError={filters.error} navigationKey={`${location.key}:${revision}`} onNavigate={(day) => setSearchParams((previous) => {
          const next = new URLSearchParams(previous); next.set('date', day); return next;
        })} /> : <>
        <div ref={resultsRef} className="schedules-results" tabIndex={-1} aria-label="Kết quả lịch kiểm tra" role="group" aria-busy={loading}>
          {!authorized ? <div className="schedules-state" role="alert"><AlertCircle size={24} aria-hidden="true" /><h2>Không thể truy cập lịch kiểm tra</h2><p>Vui lòng đăng nhập bằng tài khoản cán bộ có quyền truy cập.</p></div>
            : filters.error ? <div className="schedules-state"><CalendarDays size={24} aria-hidden="true" /><h2>Kiểm tra lại bộ lọc</h2><p>Điều chỉnh khoảng ngày hoặc đặt lại bộ lọc để tiếp tục xem lịch.</p></div>
            : error ? <div className="schedules-state schedules-error" role="alert"><AlertCircle size={24} aria-hidden="true" /><h2>Không thể tải lịch kiểm tra</h2><p>{error.message}</p>{retryable && <button className="schedules-button" type="button" onClick={() => { focusResults.current = true; retry(); }}><RefreshCw size={16} aria-hidden="true" />Thử lại</button>}</div>
            : loading ? <div className="schedules-state" role="status"><span className="schedules-loading-lines" aria-hidden="true"><span /><span /><span /></span><p>Đang tải lịch kiểm tra…</p></div>
            : data && data.data.length > 0 ? <ScheduleList schedules={data.data} />
            : data ? <div className="schedules-state" role="status"><CalendarDays size={28} aria-hidden="true" /><h2>{filtered ? 'Không tìm thấy lịch phù hợp' : 'Chưa có lịch kiểm tra'}</h2><p>{filtered ? 'Thử thay đổi trạng thái, loại kiểm tra hoặc khoảng ngày để tìm lịch kiểm tra.' : 'Lịch kiểm tra trong phạm vi được cấp quyền sẽ hiển thị tại đây.'}</p>{filtered && <button className="schedules-button" type="button" onClick={resetFilters}>Đặt lại bộ lọc</button>}</div> : null}
        </div>
        {data && <footer className="schedules-pagination">
          <p>Hiển thị <strong>{scheduleNumberFormat.format(rowStart)}–{scheduleNumberFormat.format(rowEnd)}</strong> / {scheduleNumberFormat.format(data.meta.total)} lịch</p>
          <div className="schedules-pagination-controls">
            <label htmlFor="schedule-limit">Số dòng</label>
            <ScheduleSelect id="schedule-limit" value={query.limit} onChange={(event) => {
              const limit = Number(event.target.value);
              focusResults.current = true;
              setSearchParams((previous) => { const next = new URLSearchParams(previous); next.set('limit', String(limit)); next.delete('page'); return next; });
            }}>
              {![10, 20, 50, 100].includes(query.limit ?? 20) && <option value={query.limit}>{query.limit}</option>}
              {[10, 20, 50, 100].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
            </ScheduleSelect>
            <nav aria-label="Phân trang lịch kiểm tra">
              <button type="button" className="schedules-button schedules-page-button" aria-label="Trang trước" disabled={data.meta.page <= 1 || data.meta.totalPages === 0} onClick={() => changePage(data.meta.page - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
              <span className="schedules-page-position" aria-live="polite">{data.meta.totalPages ? `Trang ${scheduleNumberFormat.format(data.meta.page)} / ${scheduleNumberFormat.format(data.meta.totalPages)}` : 'Chưa có trang kết quả'}</span>
              <button type="button" className="schedules-button schedules-page-button" aria-label="Trang sau" disabled={data.meta.page >= data.meta.totalPages} onClick={() => changePage(data.meta.page + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
            </nav>
          </div>
        </footer>}
        </>}
      </div>
    </section>
    </ScheduleActionsContext.Provider>
  );
}
