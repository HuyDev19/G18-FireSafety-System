import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, MapPin, Filter, RefreshCw, Database, AlertTriangle } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { ApiResponse } from '../../types/pccc.types';
import { GisMapContainer } from './GisMapContainer';
import { DEMO_GIS_FACILITIES, type GisFacilityPoint } from './gisMap.types';

export function GisMapPage() {
  const navigate = useNavigate();
  const [facilities, setFacilities] = useState<GisFacilityPoint[]>(DEMO_GIS_FACILITIES);
  const [dataSource, setDataSource] = useState<'live' | 'fallback'>('fallback');
  const [loading, setLoading] = useState<boolean>(true);
  const [district, setDistrict] = useState<string>('ALL');
  const [riskLevel, setRiskLevel] = useState<string>('ALL');
  const [onlyOpenViolations, setOnlyOpenViolations] = useState<boolean>(false);

  const loadMarkers = useCallback(async () => {
    setLoading(true);
    try {
      const response = (await apiClient.get<ApiResponse<GisFacilityPoint[]>>(
        '/facilities/map-markers',
      )) as unknown as ApiResponse<GisFacilityPoint[]>;

      if (response?.success && Array.isArray(response.data)) {
        setFacilities(response.data);
        setDataSource('live');
      } else {
        setFacilities(DEMO_GIS_FACILITIES);
        setDataSource('fallback');
      }
    } catch {
      setFacilities(DEMO_GIS_FACILITIES);
      setDataSource('fallback');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMarkers();
  }, [loadMarkers]);

  const districts = useMemo(() => {
    const unique = new Set(facilities.map((item) => item.district).filter(Boolean));
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [facilities]);

  const filteredFacilities = useMemo(() => {
    return facilities.filter((item) => {
      const matchDistrict =
        district === 'ALL' || item.district.toLowerCase() === district.toLowerCase();
      const matchRisk = riskLevel === 'ALL' || item.riskLevel === riskLevel;
      const matchViolation = !onlyOpenViolations || item.hasOpenViolation === true;
      return matchDistrict && matchRisk && matchViolation;
    });
  }, [facilities, district, riskLevel, onlyOpenViolations]);

  return (
    <div className="flex flex-col h-[calc(100vh-40px)] p-4 space-y-4 max-w-7xl mx-auto">
      {/* Header & Legend */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-rose-600 font-bold text-xl">
            <Flame className="w-6 h-6" />
            <span>Bản đồ số Quản trị An toàn PCCC TP. Hồ Chí Minh (FR-09)</span>
          </div>
          <p className="text-sm text-slate-500 mt-1 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Giám sát vị trí cơ sở, phân loại mức nguy hiểm cháy nổ theo Luật 55/2024 &amp; NĐ 105/2025/NĐ-CP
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
                Dữ liệu trực tiếp Cloud DB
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

      {/* Filter toolbar */}
      <div className="bg-white px-4 py-3 rounded-lg shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 text-slate-700 font-medium">
            <Filter className="w-4 h-4 text-blue-600" />
            <span>Bộ lọc GIS:</span>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="gis-district-filter" className="text-slate-500 text-xs font-medium">
              Địa bàn:
            </label>
            <select
              id="gis-district-filter"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              className="border border-slate-300 rounded-md px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="ALL">Toàn TP.HCM (Tất cả)</option>
              {districts.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="gis-risk-filter" className="text-slate-500 text-xs font-medium">
              Mức nguy cơ:
            </label>
            <select
              id="gis-risk-filter"
              value={riskLevel}
              onChange={(e) => setRiskLevel(e.target.value)}
              className="border border-slate-300 rounded-md px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="ALL">Tất cả mức độ</option>
              <option value="HIGH">Nguy cơ Cao (Đỏ)</option>
              <option value="MEDIUM">Nguy cơ Trung bình (Vàng)</option>
              <option value="LOW">Nguy cơ Thấp (Xanh)</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyOpenViolations}
              onChange={(e) => setOnlyOpenViolations(e.target.checked)}
              className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span>Chỉ hiện cơ sở có vi phạm mở</span>
          </label>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 font-medium">
          <span>
            Hiển thị:{' '}
            <span className="text-blue-600 font-bold">{filteredFacilities.length}</span> /{' '}
            {facilities.length} cơ sở
          </span>
          <button
            type="button"
            onClick={() => void loadMarkers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại</span>
          </button>
        </div>
      </div>

      {/* Map View */}
      <div className="flex-1 min-h-[500px] bg-slate-100 rounded-xl overflow-hidden relative shadow-sm">
        <GisMapContainer
          facilities={filteredFacilities}
          onSelectFacility={(facilityId) => navigate(`/facilities/${facilityId}`)}
        />
      </div>
    </div>
  );
}
