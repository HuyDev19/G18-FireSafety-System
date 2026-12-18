import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPinOff } from 'lucide-react';
import type { RiskLevelCode } from '../../types/pccc.types';
import type { PublicFacilitySummary } from './publicLookup.types';

const HCMC_CENTER: [number, number] = [10.7769, 106.7009];

const RISK_STYLE: Record<RiskLevelCode, { bg: string; label: string; glyph: string }> = {
  HIGH: {
    bg: '#dc2626',
    label: 'Nguy cơ Cao',
    glyph:
      '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="none" stroke="white" stroke-width="2.1" stroke-linejoin="round"/><line x1="12" y1="8" x2="12" y2="12.5" stroke="white" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16" r="1.15" fill="white"/>',
  },
  MEDIUM: {
    bg: '#f59e0b',
    label: 'Trung bình',
    glyph:
      '<path d="M6 20V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15" fill="none" stroke="white" stroke-width="2" stroke-linejoin="round"/><line x1="4" y1="20" x2="20" y2="20" stroke="white" stroke-width="2" stroke-linecap="round"/><rect x="9.5" y="7.5" width="1.8" height="2" fill="white"/><rect x="12.7" y="7.5" width="1.8" height="2" fill="white"/><rect x="9.5" y="11.5" width="1.8" height="2" fill="white"/><rect x="12.7" y="11.5" width="1.8" height="2" fill="white"/>',
  },
  LOW: {
    bg: '#16a34a',
    label: 'An toàn (Thấp)',
    glyph:
      '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="none" stroke="white" stroke-width="2.1" stroke-linejoin="round"/><polyline points="9 12 11.2 14.2 15.5 9.8" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPublicPinIcon(riskLevel: RiskLevelCode): L.DivIcon {
  const style = RISK_STYLE[riskLevel];
  return L.divIcon({
    className: 'public-gis-pin-icon',
    html: `<div style="position:relative;width:34px;height:40px;display:flex;align-items:flex-start;justify-content:center;filter:drop-shadow(0 3px 5px rgba(15,23,42,0.32));">
      <div style="width:30px;height:30px;border-radius:50%;background:${style.bg};border:2.5px solid #ffffff;display:flex;align-items:center;justify-content:center;">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">${style.glyph}</svg>
      </div>
      <div style="position:absolute;bottom:2px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid ${style.bg};"></div>
    </div>`,
    iconSize: [34, 40],
    iconAnchor: [17, 38],
    popupAnchor: [0, -34],
  });
}

interface Props {
  facilities: PublicFacilitySummary[];
  onSelectFacility: (facility: PublicFacilitySummary) => void;
}

export function PublicLookupMap({ facilities, onSelectFacility }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectFacility);
  onSelectRef.current = onSelectFacility;

  const mappableFacilities = useMemo(
    () =>
      facilities.filter(
        (item): item is PublicFacilitySummary & { latitude: number; longitude: number } =>
          typeof item.latitude === 'number' &&
          Number.isFinite(item.latitude) &&
          typeof item.longitude === 'number' &&
          Number.isFinite(item.longitude),
      ),
    [facilities],
  );

  useEffect(() => {
    const node = containerRef.current;
    if (!node || mapRef.current) return;

    const map = L.map(node, {
      center: HCMC_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (mappableFacilities.length === 0) return;

    const bounds = L.latLngBounds([]);

    for (const facility of mappableFacilities) {
      const latLng: [number, number] = [facility.latitude, facility.longitude];
      bounds.extend(latLng);

      const risk = RISK_STYLE[facility.riskLevel];
      const fullAddress = [facility.address, facility.ward, facility.district]
        .filter((part) => part.trim().length > 0)
        .join(', ');
      const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${facility.latitude},${facility.longitude}`;

      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '230px';
      popupEl.style.maxWidth = '270px';
      popupEl.style.fontFamily = 'inherit';
      popupEl.innerHTML = `
        <div style="font-size:11px;color:#64748b;font-weight:600;">${escapeHtml(facility.code)}</div>
        <div style="font-size:13.5px;font-weight:700;color:#0d3b6e;margin-top:2px;line-height:1.35;">${escapeHtml(facility.name)}</div>
        <div style="font-size:12px;color:#475569;margin-top:4px;">${escapeHtml(fullAddress || 'TP. Hồ Chí Minh')}</div>
        <div style="margin-top:8px;display:inline-flex;align-items:center;gap:6px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;color:#fff;background:${risk.bg};">
          ${escapeHtml(risk.label)}
        </div>
        <div style="margin-top:10px;display:flex;gap:6px;">
          <button type="button" data-action="detail" style="flex:1;padding:6px 8px;border-radius:7px;border:0;background:#0d3b6e;color:#fff;font-size:12px;font-weight:600;cursor:pointer;">
            Xem phiếu công khai
          </button>
          <a href="${directionsUrl}" target="_blank" rel="noopener noreferrer" style="padding:6px 9px;border-radius:7px;border:1px solid #cbd5e1;background:#fff;color:#0d3b6e;font-size:12px;font-weight:600;text-decoration:none;white-space:nowrap;">
            Chỉ đường ↗
          </a>
        </div>
      `;

      const detailBtn = popupEl.querySelector<HTMLButtonElement>('button[data-action="detail"]');
      if (detailBtn) {
        detailBtn.addEventListener('click', () => onSelectRef.current(facility));
      }

      L.marker(latLng, { icon: createPublicPinIcon(facility.riskLevel) })
        .bindPopup(popupEl)
        .addTo(layer);
    }

    if (mappableFacilities.length === 1) {
      map.setView([mappableFacilities[0].latitude, mappableFacilities[0].longitude], 15, {
        animate: true,
      });
    } else if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }
  }, [mappableFacilities]);

  if (facilities.length > 0 && mappableFacilities.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center text-sm text-slate-600">
        <MapPinOff className="h-7 w-7 text-slate-400" />
        <p className="font-semibold text-slate-800">Chưa có tọa độ bản đồ từ API công khai</p>
        <p className="max-w-md text-xs text-slate-500">
          Dữ liệu hiện tại chưa trả kèm tọa độ địa lý (vĩ độ/kinh độ). Bạn hãy chuyển sang chế độ{' '}
          <strong>Danh sách</strong> để tra cứu đầy đủ.
        </p>
      </div>
    );
  }

  return (
    <div className="relative isolate z-0 h-[420px] sm:h-[520px] w-full bg-slate-100">
      <div ref={containerRef} className="h-full w-full" aria-label="Bản đồ công khai an toàn PCCC TP.HCM" />
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 sm:right-auto z-[500] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-xs">
        <span className="flex items-center gap-1.5 text-rose-600">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
          Nguy cơ Cao
        </span>
        <span className="flex items-center gap-1.5 text-amber-600">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          Trung bình
        </span>
        <span className="flex items-center gap-1.5 text-emerald-600">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
          An toàn (Thấp)
        </span>
      </div>
    </div>
  );
}
