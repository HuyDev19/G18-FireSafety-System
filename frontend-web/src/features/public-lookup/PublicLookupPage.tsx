import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Database,
  Eye,
  Info,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  PhoneCall,
  QrCode,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldHalf,
  X,
} from 'lucide-react';
import pcccLogo from '../../assets/pccc-logo.png';
import type { RiskLevelCode } from '../../types/pccc.types';
import { PDF_HASH_PARAM } from '../inspections/pc03/verification';
import { PublicFacilityDetailModal } from './PublicFacilityDetailModal';
import { PublicLookupMap } from './PublicLookupMap';
import { PublicPc03VerifyPanel } from './PublicPc03VerifyPanel';
import { searchPublicFacilities } from './publicLookup.api';
import {
  HCMC_PUBLIC_DISTRICTS,
  type PublicFacilitySearchResult,
  type PublicFacilityStatus,
  type PublicFacilitySummary,
} from './publicLookup.types';

type LookupTab = 'facilities' | 'verify-pc03';
type FacilityViewMode = 'list' | 'map';

const riskBadges: Record<RiskLevelCode, { label: string; className: string }> = {
  LOW: { label: 'Thấp (An toàn)', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  MEDIUM: { label: 'Trung bình', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  HIGH: { label: 'Nguy cơ Cao', className: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const statusLabels: Record<PublicFacilityStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  SUSPENDED: 'Tạm đình chỉ',
  CLOSED: 'Ngừng hoạt động',
};

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function formatDate(iso: string | null): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return 'Chưa cập nhật';
  return dateFormat.format(new Date(iso));
}

export function PublicLookupPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlPdfHash = searchParams.get(PDF_HASH_PARAM) ?? '';

  const [activeTab, setActiveTab] = useState<LookupTab>(() =>
    searchParams.has(PDF_HASH_PARAM) ? 'verify-pc03' : 'facilities',
  );
  const [viewMode, setViewMode] = useState<FacilityViewMode>('map');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [district, setDistrict] = useState('');
  const [riskLevel, setRiskLevel] = useState<RiskLevelCode | ''>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicFacilitySearchResult | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<PublicFacilitySummary | null>(null);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Cổng Tra cứu An toàn PCCC Công khai | TP. Hồ Chí Minh';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  useEffect(() => {
    if (searchParams.has(PDF_HASH_PARAM)) {
      setActiveTab('verify-pc03');
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (activeTab !== 'facilities') return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    searchPublicFacilities(
      {
        search: debouncedSearch || undefined,
        district: district || undefined,
        riskLevel: riskLevel || undefined,
        page: viewMode === 'map' ? 1 : page,
        limit: viewMode === 'map' ? 50 : 10,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) setResult(res);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setResult(null);
          setError(err instanceof Error ? err.message : 'Không thể tải danh sách cơ sở.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [activeTab, viewMode, debouncedSearch, district, riskLevel, page]);

  function handleTabSwitch(tab: LookupTab) {
    setActiveTab(tab);
    if (tab === 'facilities' && searchParams.has(PDF_HASH_PARAM)) {
      const next = new URLSearchParams(searchParams);
      next.delete(PDF_HASH_PARAM);
      setSearchParams(next, { replace: true });
    }
  }

  function handlePdfHashChange(hash: string) {
    const next = new URLSearchParams(searchParams);
    if (hash) {
      next.set(PDF_HASH_PARAM, hash);
    } else {
      next.delete(PDF_HASH_PARAM);
    }
    setSearchParams(next, { replace: true });
  }

  function resetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setDistrict('');
    setRiskLevel('');
    setPage(1);
  }

  const hasFilters = Boolean(searchInput.trim() || district || riskLevel);

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900 flex flex-col">
      {/* GovTech Topbar — đồng bộ màu navy #0d3b6e & logo chuẩn AppLayout / LoginPage */}
      <header
        className="text-white shadow-xs"
        style={{
          background: 'linear-gradient(155deg, #102f53 0%, #0d3b6e 49%, #092e55 100%)',
        }}
      >
        <div className="mx-auto flex min-h-[72px] max-w-[1440px] flex-col gap-3 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6 sm:py-2.5">
          <div className="flex items-center justify-between gap-2">
            <Link to="/tra-cuu" className="flex min-w-0 items-center gap-3 text-white no-underline">
              <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-[12px] sm:rounded-[14px] bg-white p-1.5 shadow-xs">
                <img
                  src={pcccLogo}
                  alt="Biểu trưng Cảnh sát PCCC và CNCH"
                  className="h-full w-full object-contain"
                />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-blue-200/90">
                  Phòng Cảnh sát PCCC & CNCH · TP.HCM
                </p>
                <p className="truncate text-sm font-extrabold tracking-wide text-white sm:text-base">
                  QUẢN LÝ AN TOÀN PCCC
                </p>
              </div>
            </Link>

            <span
              title="Đường dây nóng báo cháy khẩn cấp 24/7"
              className="inline-flex sm:hidden shrink-0 items-center gap-1 rounded-lg border border-rose-300/40 bg-rose-600/90 px-2 py-1.5 text-[11px] font-bold text-white"
            >
              <PhoneCall className="h-3 w-3" />
              <span>114</span>
            </span>
          </div>

          <nav
            aria-label="Liên kết cổng đăng nhập"
            className="grid grid-cols-2 gap-2 text-xs font-semibold sm:flex sm:flex-wrap sm:items-center"
          >
            <span
              title="Đường dây nóng báo cháy khẩn cấp 24/7"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-rose-300/40 bg-rose-600/90 px-2.5 py-2 text-white"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span>Báo cháy: 114</span>
            </span>
            <Link
              to="/doanh-nghiep/login"
              className="inline-flex min-h-[40px] sm:min-h-0 items-center justify-center rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-center text-white transition hover:bg-white/20 sm:px-3.5"
            >
              Cổng Doanh nghiệp
            </Link>
            <Link
              to="/admin-portal/login"
              className="inline-flex min-h-[40px] sm:min-h-0 items-center justify-center rounded-lg bg-white px-3 py-2 text-center text-[#0d3b6e] shadow-2xs transition hover:bg-blue-50 sm:px-3.5"
            >
              Cổng Cán bộ
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 space-y-5">
        {/* Page Heading — đồng bộ phong cách các trang quản lý (đặt trực tiếp trên nền #f4f7fb) */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-[24px] sm:text-[28px] font-bold leading-[1.3] tracking-[-0.02em] text-[#0d3b6e]">
              Cổng Tra cứu An toàn PCCC Công khai
            </h1>
            <p className="mt-1.5 text-[14px] sm:text-[15px] leading-[1.6] text-[#475569]">
              Tra cứu miễn phí mức độ an toàn PCCC cơ sở tại TP.HCM và xác thực biên bản kiểm tra PC03 qua mã QR.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Chức năng cổng tra cứu công khai"
            className="grid w-full grid-cols-2 rounded-[11px] border border-[#e5ebf1] bg-[#edf2f8] p-1 sm:inline-flex sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'facilities'}
              onClick={() => handleTabSwitch('facilities')}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[8px] px-2.5 py-2 text-xs font-semibold transition sm:px-4 ${
                activeTab === 'facilities'
                  ? 'border border-[#dbe3ef] bg-white text-[#0d3b6e] shadow-2xs'
                  : 'border border-transparent text-[#4e6175] hover:text-[#0d3b6e]'
              }`}
            >
              <Building2 className="h-4 w-4 shrink-0" />
              <span className="truncate">Tra cứu cơ sở</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'verify-pc03'}
              onClick={() => handleTabSwitch('verify-pc03')}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[8px] px-2.5 py-2 text-xs font-semibold transition sm:px-4 ${
                activeTab === 'verify-pc03'
                  ? 'border border-[#dbe3ef] bg-white text-[#0d3b6e] shadow-2xs'
                  : 'border border-transparent text-[#4e6175] hover:text-[#0d3b6e]'
              }`}
            >
              <QrCode className="h-4 w-4 shrink-0" />
              <span className="truncate">Xác thực PC03</span>
            </button>
          </div>
        </div>

        {activeTab === 'verify-pc03' ? (
          <PublicPc03VerifyPanel initialHash={urlPdfHash} onHashChange={handlePdfHashChange} />
        ) : (
          <div className="space-y-4">
            {/* Search & Filters */}
            <div className="rounded-xl border border-[#dbe3ef] bg-white p-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="relative md:col-span-6">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    placeholder="Tìm theo tên cơ sở, mã cơ sở hoặc địa chỉ..."
                    aria-label="Tìm kiếm cơ sở PCCC công khai"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-8 text-sm text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="md:col-span-3">
                  <select
                    aria-label="Lọc theo quận hoặc huyện"
                    value={district}
                    onChange={(event) => {
                      setDistrict(event.target.value);
                      setPage(1);
                    }}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">Toàn TP. Hồ Chí Minh</option>
                    {HCMC_PUBLIC_DISTRICTS.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <select
                    aria-label="Lọc theo mức độ nguy cơ cháy nổ"
                    value={riskLevel}
                    onChange={(event) => {
                      setRiskLevel(event.target.value as RiskLevelCode | '');
                      setPage(1);
                    }}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">Tất cả mức nguy cơ</option>
                    <option value="LOW">Nguy cơ Thấp (An toàn)</option>
                    <option value="MEDIUM">Nguy cơ Trung bình</option>
                    <option value="HIGH">Nguy cơ Cao</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {result && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${
                        result.source === 'live'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {result.source === 'live' ? (
                        <>
                          <Database className="h-3.5 w-3.5" />
                          Dữ liệu hệ thống
                        </>
                      ) : (
                        <>
                          <Info className="h-3.5 w-3.5" />
                          Dữ liệu minh họa (đang chờ API công khai)
                        </>
                      )}
                    </span>
                  )}

                  {hasFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Đặt lại bộ lọc</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {result && (
                    <span className="font-medium text-slate-600">
                      Tìm thấy <strong className="text-[#0d3b6e]">{result.total}</strong> cơ sở công khai
                    </span>
                  )}

                  <div
                    role="group"
                    aria-label="Chế độ xem cơ sở công khai"
                    className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={viewMode === 'map'}
                      onClick={() => setViewMode('map')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        viewMode === 'map'
                          ? 'bg-[#0d3b6e] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                      <span>Bản đồ</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === 'list'}
                      onClick={() => setViewMode('list')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        viewMode === 'list'
                          ? 'bg-[#0d3b6e] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                      <span>Danh sách</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Results Area */}
            <div className="rounded-xl border border-[#dbe3ef] bg-white overflow-hidden">
              {loading ? (
                <div role="status" className="flex flex-col items-center justify-center gap-2 py-14 text-sm text-slate-600">
                  <Loader2 className="h-6 w-6 animate-spin text-[#0d3b6e]" />
                  <span>Đang tải dữ liệu cơ sở công khai…</span>
                </div>
              ) : error ? (
                <div role="alert" className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center text-sm text-rose-700">
                  <AlertCircle className="h-6 w-6" />
                  <p>{error}</p>
                </div>
              ) : result && result.items.length > 0 ? (
                viewMode === 'map' ? (
                  <PublicLookupMap
                    facilities={result.items}
                    onSelectFacility={(facility) => setSelectedFacility(facility)}
                  />
                ) : (
                <>
                  {/* Mobile Card List (không cần cuộn ngang trên điện thoại) */}
                  <ul className="divide-y divide-slate-100 md:hidden">
                    {result.items.map((item) => {
                      const badge = riskBadges[item.riskLevel];
                      const addr = [item.address, item.ward, item.district]
                        .filter((part) => part.trim().length > 0)
                        .join(', ');
                      return (
                        <li key={item.code} className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-slate-500">{item.code}</p>
                              <h3 className="mt-0.5 text-sm font-bold text-[#0d3b6e] leading-snug">
                                {item.name}
                              </h3>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                            >
                              {item.riskLevel === 'HIGH' ? (
                                <ShieldAlert className="h-3 w-3" />
                              ) : item.riskLevel === 'MEDIUM' ? (
                                <ShieldHalf className="h-3 w-3" />
                              ) : (
                                <ShieldCheck className="h-3 w-3" />
                              )}
                              {badge.label}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">{item.facilityTypeName}</p>
                          <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-700">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>{addr || 'TP. Hồ Chí Minh'}</span>
                          </p>
                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                            <span className="text-slate-500">
                              Kiểm tra: <strong className="text-slate-700">{formatDate(item.lastInspectedAt)}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedFacility(item)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-[#0d3b6e] hover:bg-blue-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Xem phiếu</span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Desktop/Tablet Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                        <tr>
                          <th scope="col" className="px-4 py-3">Cơ sở & Loại hình</th>
                          <th scope="col" className="px-4 py-3">Địa chỉ</th>
                          <th scope="col" className="px-4 py-3">Mức độ an toàn</th>
                          <th scope="col" className="px-4 py-3">Kiểm tra gần nhất</th>
                          <th scope="col" className="px-4 py-3 text-right">Chi tiết</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {result.items.map((item) => {
                          const badge = riskBadges[item.riskLevel];
                          return (
                            <tr
                              key={item.code}
                              onClick={() => setSelectedFacility(item)}
                              className="cursor-pointer transition hover:bg-slate-50/80"
                            >
                              <td className="px-4 py-3.5 align-top">
                                <div className="font-semibold text-[#0d3b6e]">{item.name}</div>
                                <div className="mt-0.5 text-xs text-slate-500">
                                  {item.code} · {item.facilityTypeName}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-top text-slate-700">
                                <div className="flex items-start gap-1.5">
                                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                  <span>
                                    {[item.address, item.ward, item.district]
                                      .filter((part) => part.trim().length > 0)
                                      .join(', ')}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-top">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                                >
                                  {item.riskLevel === 'HIGH' ? (
                                    <ShieldAlert className="h-3.5 w-3.5" />
                                  ) : item.riskLevel === 'MEDIUM' ? (
                                    <ShieldHalf className="h-3.5 w-3.5" />
                                  ) : (
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                  )}
                                  {badge.label}
                                </span>
                                <div className="mt-1 text-xs text-slate-500">
                                  {statusLabels[item.status]}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-top whitespace-nowrap text-slate-700">
                                {formatDate(item.lastInspectedAt)}
                              </td>
                              <td className="px-4 py-3.5 align-top text-right">
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setSelectedFacility(item);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0d3b6e] hover:bg-blue-50"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>Xem phiếu</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {result.totalPages > 1 && (
                    <footer className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                      <span>
                        Trang <strong>{result.page}</strong> / {result.totalPages}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={result.page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          <span>Trước</span>
                        </button>
                        <button
                          type="button"
                          disabled={result.page >= result.totalPages}
                          onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span>Sau</span>
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </footer>
                  )}
                </>
                )
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center text-sm text-slate-600">
                  <Building2 className="h-7 w-7 text-slate-400" />
                  <p className="font-semibold text-slate-800">Không tìm thấy cơ sở phù hợp</p>
                  <p className="text-xs text-slate-500">
                    Thử nhập tên cơ sở ngắn gọn hơn hoặc thay đổi bộ lọc quận/huyện, mức nguy cơ.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white/80 py-3.5 text-center text-xs text-slate-500">
        Hệ thống Quản lý An toàn PCCC TP. Hồ Chí Minh (G1.8) · Dữ liệu công khai tuân thủ bảo vệ thông tin cá nhân
      </footer>

      {selectedFacility && (
        <PublicFacilityDetailModal
          facility={selectedFacility}
          onClose={() => setSelectedFacility(null)}
        />
      )}
    </div>
  );
}
