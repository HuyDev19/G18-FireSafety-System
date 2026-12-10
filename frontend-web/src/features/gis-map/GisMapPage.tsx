import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MapPin,
  RefreshCw,
  Database,
  AlertTriangle,
  Layers,
  Flame,
  RotateCcw,
  Search,
  X,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { ApiResponse } from '../../types/pccc.types';
import { GisMapContainer, type GisMapMode } from './GisMapContainer';
import {
  DEMO_GIS_FACILITIES,
  isFacilityOverdue,
  type GisFacilityPoint,
} from './gisMap.types';

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function GisMapPage() {
  const navigate = useNavigate();
  const [facilities, setFacilities] = useState<GisFacilityPoint[]>(DEMO_GIS_FACILITIES);
  const [dataSource, setDataSource] = useState<'live' | 'fallback'>('fallback');
  const [loading, setLoading] = useState<boolean>(true);
  const [district, setDistrict] = useState<string>('ALL');
  const [riskLevel, setRiskLevel] = useState<string>('ALL');
  const [onlyOpenViolations, setOnlyOpenViolations] = useState<boolean>(false);
  const [onlyOverdueInspection, setOnlyOverdueInspection] = useState<boolean>(false);
  const [clusteringEnabled, setClusteringEnabled] = useState<boolean>(true);
  const [mapMode, setMapMode] = useState<GisMapMode>('markers');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [focusedFacility, setFocusedFacility] = useState<{ id: string; seq: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const loadMarkers = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const response = (await apiClient.get<ApiResponse<GisFacilityPoint[]>>(
        '/facilities/map-markers',
        { signal: controller.signal },
      )) as unknown as ApiResponse<GisFacilityPoint[]>;

      if (controller.signal.aborted) return;
      if (response?.success && Array.isArray(response.data)) {
        setFacilities(response.data);
        setDataSource('live');
      } else {
        setFacilities(DEMO_GIS_FACILITIES);
        setDataSource('fallback');
      }
    } catch {
      if (controller.signal.aborted) return;
      setFacilities(DEMO_GIS_FACILITIES);
      setDataSource('fallback');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadMarkers();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadMarkers]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const districts = useMemo(() => {
    const unique = new Set(facilities.map((item) => item.district).filter(Boolean));
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [facilities]);

  const filteredFacilities = useMemo(() => {
    const nowMs = Date.now();
    return facilities.filter((item) => {
      const matchDistrict =
        district === 'ALL' || item.district.toLowerCase() === district.toLowerCase();
      const matchRisk = riskLevel === 'ALL' || item.riskLevel === riskLevel;
      const matchViolation = !onlyOpenViolations || item.hasOpenViolation === true;
      const matchOverdue = !onlyOverdueInspection || isFacilityOverdue(item, nowMs);
      return matchDistrict && matchRisk && matchViolation && matchOverdue;
    });
  }, [facilities, district, riskLevel, onlyOpenViolations, onlyOverdueInspection]);

  const searchSuggestions = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return [];
    return facilities
      .filter((item) => {
        const haystack = normalizeSearchText(`${item.code} ${item.name} ${item.district}`);
        return haystack.includes(q);
      })
      .slice(0, 6);
  }, [facilities, searchQuery]);

  const hasActiveFilters =
    district !== 'ALL' ||
    riskLevel !== 'ALL' ||
    onlyOpenViolations ||
    onlyOverdueInspection;

  const resetFilters = () => {
    setDistrict('ALL');
    setRiskLevel('ALL');
    setOnlyOpenViolations(false);
    setOnlyOverdueInspection(false);
  };

  const focusFacilityOnMap = (facility: GisFacilityPoint) => {
    const isVisible = filteredFacilities.some((item) => item.id === facility.id);
    if (!isVisible) {
      resetFilters();
    }
    setSearchQuery(`${facility.code} - ${facility.name}`);
    setSearchOpen(false);
    setFocusedFacility((prev) => ({ id: facility.id, seq: (prev?.seq ?? 0) + 1 }));
  };

  return (
    <div className="flex flex-col h-[calc(100vh-76px)] p-4 sm:p-6 space-y-4 max-w-7xl mx-auto">
      {/* Header & Legend */}
      <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] leading-[34px] font-bold text-[#0d3b6e]">
            Bản đồ PCCC
          </h1>
          <p className="text-sm text-slate-600 mt-1 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Giám sát vị trí cơ sở, mức nguy hiểm cháy nổ và tình trạng kiểm tra trên địa bàn TP. Hồ Chí Minh
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
              dataSource === 'live'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {dataSource === 'live' ? (
              <>
                <Database className="w-3.5 h-3.5" />
                Dữ liệu hệ thống
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5" />
                Chế độ dữ liệu mẫu
              </>
            )}
          </span>

          <div className="flex items-center gap-3 text-xs font-semibold bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
            <span className="flex items-center gap-1.5 text-rose-600">
              <span className="w-3 h-3 rounded-full bg-rose-600 inline-block shadow-sm" />
              Cao (&ge; 65đ)
            </span>
            <span className="flex items-center gap-1.5 text-amber-600">
              <span className="w-3 h-3 rounded-full bg-amber-500 inline-block shadow-sm" />
              TB (35–64đ)
            </span>
            <span className="flex items-center gap-1.5 text-emerald-600">
              <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block shadow-sm" />
              Thấp (0–34đ)
            </span>
          </div>
        </div>
      </div>

      {/* Filter & Search toolbar (2-row balanced layout) */}
      <div className="bg-white px-4 py-3 rounded-xl shadow-sm border border-slate-200 space-y-2.5 text-sm">
        {/* Row 1: Search + Primary Selects + Reload */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Quick Search & Fly-to */}
          <div ref={searchBoxRef} className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchSuggestions.length > 0) {
                  e.preventDefault();
                  focusFacilityOnMap(searchSuggestions[0]);
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                }
              }}
              placeholder="Tìm nhanh theo tên hoặc mã cơ sở..."
              aria-label="Tìm nhanh cơ sở trên bản đồ"
              className="w-full h-9 border border-[#8795a5] rounded-lg pl-9 pr-8 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Xóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-[1000] max-h-64 overflow-y-auto">
                {searchSuggestions.length > 0 ? (
                  searchSuggestions.map((item) => {
                    const dotColor =
                      item.riskLevel === 'HIGH'
                        ? 'bg-rose-600'
                        : item.riskLevel === 'MEDIUM'
                          ? 'bg-amber-500'
                          : 'bg-emerald-600';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => focusFacilityOnMap(item)}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b last:border-b-0 border-slate-100 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.code} · {item.district}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 shrink-0 text-[11px] font-bold text-slate-700 mt-0.5">
                          <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                          {item.riskScore}đ
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="px-3 py-2.5 text-xs text-slate-500">
                    Không tìm thấy cơ sở phù hợp.
                  </div>
                )}
              </div>
            )}
          </div>

          <select
            id="gis-district-filter"
            aria-label="Lọc theo địa bàn"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="h-9 min-w-[168px] border border-[#8795a5] rounded-lg px-3 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none bg-white"
          >
            <option value="ALL">Địa bàn: Toàn TP.HCM</option>
            {districts.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
          </select>

          <select
            id="gis-risk-filter"
            aria-label="Lọc theo mức nguy cơ"
            value={riskLevel}
            onChange={(e) => setRiskLevel(e.target.value)}
            className="h-9 min-w-[172px] border border-[#8795a5] rounded-lg px-3 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none bg-white"
          >
            <option value="ALL">Mức nguy cơ: Tất cả</option>
            <option value="HIGH">Nguy cơ Cao (Đỏ)</option>
            <option value="MEDIUM">Nguy cơ Trung bình (Vàng)</option>
            <option value="LOW">Nguy cơ Thấp (Xanh)</option>
          </select>

          <button
            type="button"
            onClick={() => void loadMarkers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại</span>
          </button>
        </div>

        {/* Row 2: Quick Filter Chips + Map Layer Chips (Left) & Count (Right) */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={onlyOpenViolations}
              onClick={() => setOnlyOpenViolations((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                onlyOpenViolations
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Vi phạm mở</span>
            </button>

            <button
              type="button"
              aria-pressed={onlyOverdueInspection}
              onClick={() => setOnlyOverdueInspection((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                onlyOverdueInspection
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Quá hạn kiểm tra</span>
            </button>

            <span className="hidden sm:inline-block h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

            {/* Segmented Control: Điểm cơ sở vs Bản đồ nhiệt */}
            <div
              role="group"
              aria-label="Chế độ hiển thị bản đồ"
              className="inline-flex items-center rounded-full border border-slate-300 bg-slate-50 p-0.5"
            >
              <button
                type="button"
                aria-pressed={mapMode === 'markers'}
                onClick={() => setMapMode('markers')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium transition ${
                  mapMode === 'markers'
                    ? 'bg-[#0d3b6e] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Điểm cơ sở</span>
              </button>
              <button
                type="button"
                aria-pressed={mapMode === 'heatmap'}
                onClick={() => setMapMode('heatmap')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium transition ${
                  mapMode === 'heatmap'
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Bản đồ nhiệt</span>
              </button>
            </div>

            {mapMode === 'markers' && (
              <button
                type="button"
                aria-pressed={clusteringEnabled}
                onClick={() => setClusteringEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                  clusteringEnabled
                    ? 'bg-[#0d3b6e]/10 text-[#0d3b6e] border-[#0d3b6e]/40'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Gom cụm điểm</span>
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Đặt lại</span>
              </button>
            )}
          </div>

          <span className="text-xs text-slate-600 font-medium ml-auto">
            Hiển thị:{' '}
            <span className="text-[#0d3b6e] font-bold">{filteredFacilities.length}</span> /{' '}
            {facilities.length} cơ sở
          </span>
        </div>
      </div>

      {/* Map View */}
      <div className="flex-1 min-h-[500px] bg-slate-100 rounded-xl overflow-hidden relative shadow-sm">
        <GisMapContainer
          facilities={filteredFacilities}
          mapMode={mapMode}
          clusteringEnabled={clusteringEnabled}
          focusedFacility={focusedFacility}
          onSelectFacility={(facilityId) => navigate(`/facilities/${facilityId}`)}
        />
      </div>
    </div>
  );
}
