import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useParams } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { LoginPage } from './features/auth/LoginPage';
import { ProtectedRoute } from './features/auth/ProtectedRoute';
import { AUTH_ROUTE_ROLES } from './features/auth/authRouting';
import { apiClient } from './services/apiClient';
import type { ApiResponse } from './types/pccc.types';

const UserManagementPage = lazy(() =>
  import('./features/auth/UserManagementPage').then((m) => ({ default: m.UserManagementPage })),
);
const GisMapPage = lazy(() =>
  import('./features/gis-map/GisMapPage').then((m) => ({ default: m.GisMapPage })),
);
const PublicLookupPage = lazy(() =>
  import('./features/public-lookup/PublicLookupPage').then((m) => ({ default: m.PublicLookupPage })),
);
const FacilityListPage = lazy(() =>
  import('./features/facilities/FacilityListPage').then((m) => ({ default: m.FacilityListPage })),
);
const FacilityDetailPage = lazy(() =>
  import('./features/facilities/FacilityDetailPage').then((m) => ({ default: m.FacilityDetailPage })),
);
const EquipmentManagementPage = lazy(() =>
  import('./features/equipments/EquipmentManagementPage').then((m) => ({
    default: m.EquipmentManagementPage,
  })),
);
const ScheduleManagementPage = lazy(() =>
  import('./features/schedules/ScheduleManagementPage').then((m) => ({
    default: m.ScheduleManagementPage,
  })),
);
const InspectionListPage = lazy(() =>
  import('./features/inspections/pc03/InspectionListPage').then((m) => ({
    default: m.InspectionListPage,
  })),
);
const InspectionExecutionPage = lazy(() =>
  import('./features/inspections/InspectionExecutionPage').then((m) => ({
    default: m.InspectionExecutionPage,
  })),
);
const ViolationIncidentPage = lazy(() =>
  import('./features/inspections/ViolationIncidentPage').then((m) => ({
    default: m.ViolationIncidentPage,
  })),
);
const DashboardReportPage = lazy(() =>
  import('./features/dashboard/DashboardReportPage').then((m) => ({
    default: m.DashboardReportPage,
  })),
);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function RouteLoadingFallback() {
  return (
    <div className="p-6 text-sm text-slate-600" role="status" aria-live="polite">
      Đang tải giao diện…
    </div>
  );
}

/**
 * Điều hướng từ mã biên bản PC03 (`inspectionId`) sang trang chi tiết biên bản theo `scheduleId`
 * (phục vụ gắn link trực tiếp từ bảng RiskScoreHistory).
 */
function InspectionDetailRedirect() {
  const { inspectionId } = useParams();
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inspectionId || !UUID_PATTERN.test(inspectionId)) {
      setError('Mã biên bản kiểm tra không hợp lệ.');
      return;
    }

    const controller = new AbortController();
    setScheduleId(null);
    setError(null);

    void apiClient
      .get<unknown, ApiResponse<{ scheduleId?: string }>>(
        `/inspections/${encodeURIComponent(inspectionId)}`,
        { signal: controller.signal },
      )
      .then((response) => {
        if (controller.signal.aborted) return;
        const targetScheduleId = response?.data?.scheduleId;
        if (targetScheduleId && UUID_PATTERN.test(targetScheduleId)) {
          setScheduleId(targetScheduleId);
        } else {
          setError('Không tìm thấy lịch kiểm tra gắn với biên bản này.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('Không thể tải thông tin biên bản kiểm tra hoặc bạn không có quyền truy cập.');
        }
      });

    return () => {
      controller.abort();
    };
  }, [inspectionId]);

  if (scheduleId) {
    return <Navigate to={`/inspections/${encodeURIComponent(scheduleId)}`} replace />;
  }

  return (
    <section className="mx-auto max-w-2xl p-6 space-y-3">
      <h1 className="text-xl font-semibold text-[#0d3b6e]">Biên bản kiểm tra PC03</h1>
      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          <p>{error}</p>
          <Link to="/inspections" className="mt-2 inline-block font-semibold text-[#0d3b6e] underline">
            Quay lại danh sách biên bản
          </Link>
        </div>
      ) : (
        <p className="text-sm text-slate-600" role="status">
          Đang mở biên bản kiểm tra…
        </p>
      )}
    </section>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/" element={<Navigate to="/tra-cuu" replace />} />

          {/* Cổng tra cứu công khai cho người dân (Không cần đăng nhập - FR-16) */}
          <Route path="/tra-cuu" element={<PublicLookupPage />} />
          <Route path="/login" element={<LoginPage ownerRoutesProtected />} />
          <Route path="/admin-portal/login" element={<LoginPage ownerRoutesProtected />} />
          <Route path="/doanh-nghiep/login" element={<LoginPage ownerRoutesProtected />} />

          {/* Các phân hệ nội bộ chỉ dành cho Cán bộ PCCC (ADMIN, LEADER, INSPECTOR) */}
          <Route element={<ProtectedRoute allowedRoles={AUTH_ROUTE_ROLES.internal} portal="internal" />}>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardReportPage />} />
              <Route path="/map" element={<GisMapPage />} />
              <Route path="/schedules" element={<ScheduleManagementPage />} />
              <Route path="/inspections" element={<InspectionListPage />} />
              <Route path="/inspections/detail/:inspectionId" element={<InspectionDetailRedirect />} />
              <Route path="/inspections/:scheduleId" element={<InspectionExecutionPage />} />
            </Route>
          </Route>

          {/* Các phân hệ dùng chung cho Cán bộ PCCC và Chủ cơ sở (OWNER) */}
          <Route element={<ProtectedRoute allowedRoles={AUTH_ROUTE_ROLES.facilities} />}>
            <Route element={<AppLayout />}>
              <Route path="/facilities" element={<FacilityListPage />} />
              <Route path="/facilities/:id" element={<FacilityDetailPage />} />
              <Route path="/equipments" element={<EquipmentManagementPage />} />
              <Route path="/violations-incidents" element={<ViolationIncidentPage />} />
            </Route>
          </Route>

          {/* Quản trị người dùng (Chỉ ADMIN và LEADER) */}
          <Route element={<ProtectedRoute allowedRoles={AUTH_ROUTE_ROLES.userManagement} portal="internal" />}>
            <Route element={<AppLayout />}>
              <Route path="/admin/users" element={<UserManagementPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
