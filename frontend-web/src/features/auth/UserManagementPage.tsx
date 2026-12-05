import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Loader2,
  LockKeyhole,
  Plus,
  Search,
  UnlockKeyhole,
  Users,
  X,
} from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { useAuthStore } from "../../stores/useAuthStore";
import "./userManagement.css";
import {
  ChangePasswordModal,
  ProvisionOwnerModal,
} from "./UserManagementModals";
import type {
  FacilityOption,
  FacilitySourceState,
} from "./UserManagementModals";
import type {
  ApiEnvelope,
  ChangePasswordPayload,
  ManagedUser,
  ProvisionOwnerPayload,
  StatusPayload,
} from "./userManagement.types";

type UserFilter = "ALL" | "ADMIN" | "LEADER" | "INSPECTOR" | "OWNER";
type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";
type PaginationItem = number | "ellipsis";

const USERS_PER_PAGE = 10;
const paginationFixtureEnabled =
  import.meta.env.DEV &&
  import.meta.env.VITE_USER_MANAGEMENT_FIXTURE === "pagination-23";
const facilityDemoEnabled =
  import.meta.env.DEV &&
  import.meta.env.VITE_FACILITY_DEMO_MODE === "true";
const paginationFixtureModulePath =
  "./userManagement.pagination.fixture";

const roleLabels: Record<ManagedUser["role"], string> = {
  ADMIN: "Quản trị viên",
  LEADER: "Lãnh đạo",
  INSPECTOR: "Cán bộ kiểm tra",
  OWNER: "Chủ cơ sở",
};

const roleBadgeClasses: Record<ManagedUser["role"], string> = {
  ADMIN: "bg-red-50 text-red-700",
  LEADER: "bg-blue-100 text-blue-900",
  INSPECTOR: "bg-cyan-50 text-cyan-700",
  OWNER: "bg-orange-50 text-orange-700",
};

const managedUserRoles = new Set<ManagedUser["role"]>([
  "ADMIN",
  "LEADER",
  "INSPECTOR",
  "OWNER",
]);

function getPaginationItems(
  currentPage: number,
  totalPages: number,
): PaginationItem[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis", totalPages];
  }

  if (currentPage >= totalPages - 3) {
    return [
      1,
      "ellipsis",
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ];
  }

  return [
    1,
    "ellipsis",
    currentPage - 1,
    currentPage,
    currentPage + 1,
    "ellipsis",
    totalPages,
  ];
}

function formatDate(value?: string | null) {
  if (!value || value.trim().length === 0) return "Chưa có dữ liệu";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa có dữ liệu";

  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" }).format(date);
}

function normalizePhone(value: string) {
  return value.replace(/\D/g, "");
}

function getErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as { response?: { data?: { message?: string } } })
      .response;
    return (
      response?.data?.message ??
      "Không thể hoàn tất thao tác. Vui lòng thử lại."
    );
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return "Không thể kết nối máy chủ. Vui lòng kiểm tra API và thử lại.";
}

function isApiEnvelope<T>(value: unknown): value is ApiEnvelope<T> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.success === "boolean" &&
    typeof candidate.message === "string" &&
    "data" in candidate
  );
}

function isApiErrorEnvelope(
  value: unknown,
): value is { success: false; message: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.success === false && typeof candidate.message === "string";
}

function extractApiData<T>(response: unknown): T {
  let envelope: ApiEnvelope<T> | null = null;

  if (isApiErrorEnvelope(response)) {
    throw new Error(response.message);
  }

  if (isApiEnvelope<T>(response)) {
    envelope = response;
  } else if (typeof response === "object" && response !== null) {
    const candidate = response as { data?: unknown };
    if (isApiErrorEnvelope(candidate.data)) {
      throw new Error(candidate.data.message);
    }
    if (isApiEnvelope<T>(candidate.data)) {
      envelope = candidate.data;
    }
  }

  if (!envelope) {
    throw new Error("Phản hồi API không đúng định dạng.");
  }

  if (!envelope.success) {
    throw new Error(envelope.message || "API không thể trả về dữ liệu.");
  }

  return envelope.data;
}

function isManagedUser(value: unknown): value is ManagedUser {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;
  const optionalStrings = [
    "phone",
    "areaCode",
    "facilityId",
    "lastLoginAt",
    "createdAt",
  ];

  return (
    typeof candidate.id === "string" &&
    typeof candidate.email === "string" &&
    typeof candidate.fullName === "string" &&
    typeof candidate.isActive === "boolean" &&
    typeof candidate.role === "string" &&
    managedUserRoles.has(candidate.role as ManagedUser["role"]) &&
    optionalStrings.every(
      (field) =>
        candidate[field] === undefined ||
        candidate[field] === null ||
        typeof candidate[field] === "string",
    ) &&
    (candidate.mustChangePassword === undefined ||
      candidate.mustChangePassword === null ||
      typeof candidate.mustChangePassword === "boolean")
  );
}

function isManagedUserList(value: unknown): value is ManagedUser[] {
  return Array.isArray(value) && value.every(isManagedUser);
}

export function UserManagementPage() {
  const currentUser = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const canManageUserActions = currentUser?.role === "ADMIN";
  const canProvisionOwner = currentUser?.role === "ADMIN"
    || currentUser?.role === "LEADER" || currentUser?.role === "INSPECTOR";
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [pendingUserIds, setPendingUserIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const pendingUserIdsRef = useRef(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(
    () => currentUser?.mustChangePassword === true,
  );
  const [modalError, setModalError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const tableSearchRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSequenceRef = useRef(0);
  const [facilityOptions, setFacilityOptions] = useState<
    readonly FacilityOption[]
  >([]);
  const [facilitySourceState, setFacilitySourceState] =
    useState<FacilitySourceState>(
      facilityDemoEnabled ? "loading" : "unavailable",
    );
  const isMandatoryPasswordChange =
    currentUser?.mustChangePassword === true;

  const dismissSuccessToast = () => {
    toastSequenceRef.current += 1;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setNotice(null);
  };

  const showSuccessToast = (message: string) => {
    const toastSequence = toastSequenceRef.current + 1;
    toastSequenceRef.current = toastSequence;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setNotice(message);
    toastTimerRef.current = window.setTimeout(() => {
      if (toastSequenceRef.current !== toastSequence) return;
      setNotice(null);
      toastTimerRef.current = null;
    }, 5000);
  };

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      if (paginationFixtureEnabled) {
        const fixtureModulePath = paginationFixtureModulePath;
        const { paginationFixtureUsers } = await import(
          /* @vite-ignore */ fixtureModulePath
        );
        setUsers(paginationFixtureUsers);
        return;
      }

      const response: unknown =
        await apiClient.get<ApiEnvelope<ManagedUser[]>>("/users");
      const usersData = extractApiData<unknown>(response);
      if (!isManagedUserList(usersData)) {
        throw new Error("Dữ liệu danh sách người dùng không đúng định dạng.");
      }
      setUsers(usersData);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  useEffect(() => {
    if (!facilityDemoEnabled) {
      setFacilityOptions([]);
      setFacilitySourceState("unavailable");
      return;
    }

    void import("./facility.demo.fixture").then(({ facilityDemoOptions }) => {
      setFacilityOptions(facilityDemoOptions);
      setFacilitySourceState("ready");
    });
  }, []);

  useEffect(() => {
    if (isMandatoryPasswordChange) {
      setModalError(null);
      setPasswordOpen(true);
    }
  }, [isMandatoryPasswordChange]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Quản trị người dùng | Hệ thống PCCC G1.8";

    return () => {
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const isPhoneQuery =
      /^\+?[\d\s().-]+$/.test(normalizedQuery) &&
      /\d/.test(normalizedQuery);
    const normalizedPhoneQuery = isPhoneQuery
      ? normalizePhone(normalizedQuery)
      : "";
    return users.filter((user) => {
      const matchesQuery =
        !normalizedQuery ||
        user.fullName.toLowerCase().includes(normalizedQuery) ||
        user.email.toLowerCase().includes(normalizedQuery) ||
        (normalizedPhoneQuery.length > 0 &&
          normalizePhone(user.phone ?? "").includes(normalizedPhoneQuery));
      const matchesRole = roleFilter === "ALL" || user.role === roleFilter;
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && user.isActive) ||
        (statusFilter === "INACTIVE" && !user.isActive);
      return matchesQuery && matchesRole && matchesStatus;
    });
  }, [query, roleFilter, statusFilter, users]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredUsers.length / USERS_PER_PAGE),
  );
  const effectivePage = Math.min(
    Math.max(currentPage, 1),
    totalPages,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [query, roleFilter, statusFilter]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(Math.max(page, 1), totalPages));
  }, [totalPages]);

  const paginatedUsers = useMemo(() => {
    const startIndex = (effectivePage - 1) * USERS_PER_PAGE;
    return filteredUsers.slice(startIndex, startIndex + USERS_PER_PAGE);
  }, [effectivePage, filteredUsers]);

  const displayStart =
    filteredUsers.length === 0 ? 0 : (effectivePage - 1) * USERS_PER_PAGE + 1;
  const displayEnd = Math.min(
    effectivePage * USERS_PER_PAGE,
    filteredUsers.length,
  );
  const paginationItems = getPaginationItems(effectivePage, totalPages);

  const activeCount = users.filter((user) => user.isActive).length;
  const inactiveCount = users.length - activeCount;

  const provisionOwner = async (payload: ProvisionOwnerPayload) => {
    const role = useAuthStore.getState().user?.role;
    if (role !== "ADMIN" && role !== "LEADER" && role !== "INSPECTOR") return;
    dismissSuccessToast();
    setModalError(null);
    setError(null);
    if (facilityDemoEnabled) {
      setModalError(
        "Chế độ demo: thao tác đã được mô phỏng. Không tạo tài khoản thật.",
      );
      return;
    }
    setActionId("provision");
    try {
      const response: unknown = await apiClient.post<ApiEnvelope<ManagedUser>>(
        "/users/provision-owner",
        payload,
      );
      extractApiData<unknown>(response);
      setProvisionOpen(false);
      showSuccessToast("Đã cấp tài khoản chủ cơ sở thành công.");
      await loadUsers();
    } catch (requestError) {
      setModalError(getErrorMessage(requestError));
    } finally {
      setActionId(null);
    }
  };

  const changePassword = async (payload: ChangePasswordPayload) => {
    dismissSuccessToast();
    setModalError(null);
    setError(null);
    setActionId("password");
    try {
      const response: unknown = await apiClient.patch<ApiEnvelope<null>>(
        "/auth/change-password",
        payload,
      );
      extractApiData<unknown>(response);
      if (isMandatoryPasswordChange) {
        updateUser({ mustChangePassword: false });
      }
      setPasswordOpen(false);
      showSuccessToast("Mật khẩu đã được cập nhật.");
    } catch (requestError) {
      setModalError(getErrorMessage(requestError));
    } finally {
      setActionId(null);
    }
  };

  const beginUserAction = (userId: string) => {
    // Lock synchronously so repeated events cannot race React's next render.
    if (pendingUserIdsRef.current.has(userId)) return false;
    pendingUserIdsRef.current.add(userId);
    setPendingUserIds(new Set(pendingUserIdsRef.current));
    return true;
  };

  const finishUserAction = (userId: string) => {
    pendingUserIdsRef.current.delete(userId);
    setPendingUserIds(new Set(pendingUserIdsRef.current));
  };

  const updateStatus = async (user: ManagedUser) => {
    if (useAuthStore.getState().user?.role !== "ADMIN" || pendingUserIdsRef.current.has(user.id)) return;
    const action = user.isActive ? "khóa" : "kích hoạt";
    if (
      !window.confirm(
        `Bạn có chắc muốn ${action} tài khoản "${user.fullName}"?`,
      )
    )
      return;
    if (useAuthStore.getState().user?.role !== "ADMIN" || !beginUserAction(user.id)) return;
    dismissSuccessToast();
    setError(null);
    try {
      const payload: StatusPayload = { isActive: !user.isActive };
      const response: unknown = await apiClient.patch<ApiEnvelope<ManagedUser>>(
        `/users/${user.id}/status`,
        payload,
      );
      extractApiData<unknown>(response);
      setUsers((current) =>
        current.map((item) =>
          item.id === user.id ? { ...item, isActive: payload.isActive } : item,
        ),
      );
      showSuccessToast(
        payload.isActive ? "Đã kích hoạt tài khoản." : "Đã khóa tài khoản.",
      );
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      finishUserAction(user.id);
    }
  };

  const resetPassword = async (user: ManagedUser) => {
    if (useAuthStore.getState().user?.role !== "ADMIN" || pendingUserIdsRef.current.has(user.id)) return;
    if (
      !window.confirm(
        `Reset mật khẩu cho "${user.fullName}"? Người dùng sẽ phải đổi mật khẩu ở lần đăng nhập tiếp theo.`,
      )
    )
      return;
    if (useAuthStore.getState().user?.role !== "ADMIN" || !beginUserAction(user.id)) return;
    dismissSuccessToast();
    setError(null);
    try {
      const response: unknown = await apiClient.post<ApiEnvelope<ManagedUser>>(
        `/users/${user.id}/reset-password`,
      );
      extractApiData<unknown>(response);
      showSuccessToast(`Đã reset mật khẩu cho ${user.fullName}.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      finishUserAction(user.id);
    }
  };

  return (
    <>
      <section className="user-management-page" aria-labelledby="user-management-title">
        <div className="mb-8 flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
          <div>
            <h1 id="user-management-title" className="page-title">
              Quản trị người dùng
            </h1>
            <p className="page-description">
              Quản lý tài khoản, phân quyền và trạng thái truy cập hệ thống.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setPasswordOpen(true)}
              className="button-secondary whitespace-nowrap"
            >
              <KeyRound size={17} aria-hidden="true" />
              Đổi mật khẩu
            </button>
            {canProvisionOwner && <button
              type="button"
              onClick={() => {
                setModalError(null);
                setProvisionOpen(true);
              }}
              className="button-primary w-fit whitespace-nowrap"
            >
              <Plus size={17} />
              Cấp tài khoản chủ cơ sở
            </button>}
          </div>
        </div>

        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          {[
            {
              label: "Tổng người dùng",
              value: users.length,
              icon: Users,
              tone: "text-blue-700 bg-blue-50",
            },
            {
              label: "Đang hoạt động",
              value: activeCount,
              icon: CheckCircle2,
              tone: "text-emerald-700 bg-emerald-50",
            },
            {
              label: "Bị khóa",
              value: inactiveCount,
              icon: LockKeyhole,
              tone: "text-red-700 bg-red-50",
            },
          ].map(({ label, value, icon: Icon, tone }) => (
            <div
              key={label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="body-copy font-medium text-slate-500">{label}</p>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone}`}
                >
                  <Icon size={18} />
                </span>
              </div>
              <p className="mt-4 text-3xl font-bold leading-9 tracking-tight text-slate-950">
                {value}
              </p>
            </div>
          ))}
        </div>

        {error && (
          <div
            className="mb-5 flex items-start justify-between gap-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            <div className="flex items-start gap-2">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Đóng thông báo lỗi"
            >
              <X size={16} />
            </button>
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-0 flex-1 sm:max-w-sm">
              <button
                type="button"
                onClick={() => tableSearchRef.current?.focus()}
                className="absolute left-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition hover:bg-blue-50 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
                aria-label="Tập trung vào ô tìm kiếm người dùng"
              >
                <Search size={17} aria-hidden="true" />
              </button>
              <input
                ref={tableSearchRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Tìm theo tên, email hoặc số điện thoại..."
                className="field-control pl-10"
                aria-label="Tìm người dùng"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={roleFilter}
                onChange={(event) => {
                  setRoleFilter(event.target.value as UserFilter);
                  setCurrentPage(1);
                }}
                className="filter-control"
                aria-label="Lọc theo vai trò"
              >
                <option value="ALL">Tất cả vai trò</option>
                <option value="ADMIN">Quản trị viên</option>
                <option value="LEADER">Lãnh đạo</option>
                <option value="INSPECTOR">Cán bộ kiểm tra</option>
                <option value="OWNER">Chủ cơ sở</option>
              </select>
              <select
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value as StatusFilter);
                  setCurrentPage(1);
                }}
                className="filter-control"
                aria-label="Lọc theo trạng thái"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="INACTIVE">Bị khóa</option>
              </select>
            </div>
          </div>

          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {loading
              ? "Đang tải danh sách người dùng."
              : error
                ? ""
                : `Tìm thấy ${filteredUsers.length} người dùng. Hiển thị ${displayStart}–${displayEnd}.`}
          </div>
          <div className="overflow-x-auto">
            <table aria-busy={loading} className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#f8fafc]">
                <tr>
                  <th className="table-heading px-5 py-3">Người dùng</th>
                  <th className="table-heading px-5 py-3">Vai trò</th>
                  <th className="table-heading px-5 py-3">Liên hệ</th>
                  <th className="table-heading px-5 py-3">Trạng thái</th>
                  <th className="table-heading px-5 py-3">
                    Ngày tạo
                  </th>
                  {canManageUserActions && <th className="table-heading px-5 py-3 text-right">
                    Thao tác
                  </th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td
                      colSpan={canManageUserActions ? 6 : 5}
                      className="px-5 py-14 text-center text-slate-500"
                    >
                      <Loader2
                        size={22}
                        className="mx-auto mb-2 animate-spin text-blue-600"
                      />
                      Đang tải danh sách người dùng...
                    </td>
                  </tr>
                )}
                {!loading && filteredUsers.length === 0 && (
                  <tr>
                    <td
                      colSpan={canManageUserActions ? 6 : 5}
                      className="px-5 py-14 text-center text-slate-500"
                    >
                      Không tìm thấy người dùng phù hợp.
                    </td>
                  </tr>
                )}
                {!loading &&
                  paginatedUsers.map((user) => (
                    <tr
                      key={user.id}
                      className="transition hover:bg-blue-50/40"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 font-bold text-slate-600">
                            {user.fullName.charAt(0)}
                          </span>
                          <div>
                            <p className="font-semibold text-slate-800">
                              {user.fullName}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${roleBadgeClasses[user.role]}`}
                        >
                          {roleLabels[user.role]}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {user.phone ?? "—"}
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${user.isActive ? "text-emerald-700" : "text-red-700"}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${user.isActive ? "bg-emerald-500" : "bg-red-500"}`}
                          />
                          {user.isActive ? "Đang hoạt động" : "Bị khóa"}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {formatDate(user.createdAt)}
                      </td>
                      {canManageUserActions && <td className="px-5 py-4 text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void updateStatus(user)}
                            disabled={pendingUserIds.has(user.id)}
                            className="icon-button"
                            title={
                              user.isActive
                                ? "Khóa tài khoản"
                                : "Kích hoạt tài khoản"
                            }
                            aria-label={
                              user.isActive
                                ? "Khóa tài khoản"
                                : "Kích hoạt tài khoản"
                            }
                          >
                            {pendingUserIds.has(user.id) ? (
                              <Loader2 size={17} className="animate-spin" />
                            ) : user.isActive ? (
                              <LockKeyhole size={17} />
                            ) : (
                              <UnlockKeyhole size={17} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void resetPassword(user)}
                            disabled={pendingUserIds.has(user.id)}
                            className="icon-button"
                            title="Reset mật khẩu"
                            aria-label="Reset mật khẩu"
                          >
                            <KeyRound size={17} />
                          </button>
                        </div>
                      </td>}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-4 border-t border-slate-100 px-5 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span className="shrink-0">
              Hiển thị {displayStart}–{displayEnd} trên tổng{" "}
              {filteredUsers.length} người dùng
            </span>
            {!loading && filteredUsers.length > 0 && (
              <nav
                className="flex flex-wrap items-center justify-start gap-1 sm:justify-end"
                aria-label="Phân trang danh sách người dùng"
              >
              <button
                type="button"
                onClick={() => setCurrentPage(Math.max(effectivePage - 1, 1))}
                disabled={effectivePage === 1}
                className="inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:bg-white disabled:hover:text-slate-600"
                aria-label="Trang trước"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              {paginationItems.map((item, index) =>
                item === "ellipsis" ? (
                  <span
                    key={`ellipsis-${index}`}
                    className="inline-flex h-9 min-w-9 items-center justify-center px-1 text-slate-400"
                    aria-hidden="true"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCurrentPage(item)}
                    className={`inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 font-semibold transition focus:outline-none focus:ring-4 focus:ring-blue-100 ${
                      item === effectivePage
                        ? "border-[#0d3b6e] bg-[#0d3b6e] text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                    aria-label={`Trang ${item}`}
                    aria-current={
                      item === effectivePage ? "page" : undefined
                    }
                  >
                    {item}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() =>
                  setCurrentPage(Math.min(effectivePage + 1, totalPages))
                }
                disabled={effectivePage === totalPages}
                className="inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:bg-white disabled:hover:text-slate-600"
                aria-label="Trang sau"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              </nav>
            )}
          </div>
        </div>
      </section>

      {notice && (
        <div
          className="fixed right-4 top-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm items-start gap-3 rounded-xl border border-emerald-200 bg-white p-4 text-emerald-900 shadow-xl"
          role="status"
          aria-live="polite"
        >
          <CheckCircle2
            size={20}
            className="mt-0.5 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Thao tác thành công</p>
            <p className="mt-1 text-sm leading-5 text-emerald-800">
              {notice}
            </p>
          </div>
          <button
            type="button"
            onClick={dismissSuccessToast}
            className="shrink-0 rounded-md p-1 text-emerald-700 transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            aria-label="Đóng thông báo thành công"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {provisionOpen && canProvisionOwner && (
        <ProvisionOwnerModal
          isSubmitting={actionId === "provision"}
          error={modalError}
          onClose={() => setProvisionOpen(false)}
          onSubmit={provisionOwner}
          facilityOptions={facilityOptions}
          facilitySourceState={facilitySourceState}
          isFacilityDemoMode={facilityDemoEnabled}
        />
      )}
      {passwordOpen && (
        <ChangePasswordModal
          isSubmitting={actionId === "password"}
          error={modalError}
          isMandatory={isMandatoryPasswordChange}
          onClose={() => {
            if (!isMandatoryPasswordChange) {
              setPasswordOpen(false);
            }
          }}
          onSubmit={changePassword}
        />
      )}
    </>
  );
}
