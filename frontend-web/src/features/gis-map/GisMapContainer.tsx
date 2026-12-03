import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { GisFacilityPoint } from './gisMap.types';

export type { GisFacilityPoint };

interface GisMapContainerProps {
  facilities: GisFacilityPoint[];
  center?: [number, number];
  zoom?: number;
  onSelectFacility?: (facilityId: string) => void;
}

const RISK_STYLES = {
  HIGH: { color: '#dc2626', label: 'NGUY CƠ CAO', badgeColor: '#dc2626' },
  MEDIUM: { color: '#f59e0b', label: 'NGUY CƠ TRUNG BÌNH', badgeColor: '#d97706' },
  LOW: { color: '#16a34a', label: 'NGUY CƠ THẤP', badgeColor: '#16a34a' },
} as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createRiskMarkerIcon(
  riskLevel: GisFacilityPoint['riskLevel'],
  hasOpenViolation?: boolean,
) {
  const { color } = RISK_STYLES[riskLevel] ?? RISK_STYLES.LOW;
  const ringStyle = hasOpenViolation
    ? 'box-shadow: 0 0 0 3px rgba(220,38,38,0.35), 0 2px 6px rgba(0,0,0,0.35);'
    : 'box-shadow: 0 2px 6px rgba(0,0,0,0.35);';

  const html = `
    <div style="
      background-color: ${color};
      width: 28px;
      height: 28px;
      border-radius: 50% 50% 50% 0;
      transform: rotate(-45deg);
      border: 2px solid white;
      ${ringStyle}
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    ">
      <span style="
        transform: rotate(45deg);
        color: white;
        font-size: 13px;
        line-height: 1;
      ">🔥</span>
    </div>
  `;

  return L.divIcon({
    className: 'pccc-gis-marker',
    html,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });
}

function formatLocation(fac: GisFacilityPoint): string {
  if (fac.address) {
    return fac.district ? `${fac.address}, ${fac.district}` : fac.address;
  }
  return [fac.ward, fac.district].filter(Boolean).join(', ') || 'TP. Hồ Chí Minh';
}

export function GisMapContainer({
  facilities,
  center = [10.7769, 106.7009],
  zoom = 12,
  onSelectFacility,
}: GisMapContainerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectFacility);
  onSelectRef.current = onSelectFacility;

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center,
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | PCCC GovTech G18',
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = markersLayer;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    const coords: [number, number][] = [];

    facilities.forEach((fac) => {
      if (typeof fac.latitude !== 'number' || typeof fac.longitude !== 'number') return;
      if (Number.isNaN(fac.latitude) || Number.isNaN(fac.longitude)) return;

      coords.push([fac.latitude, fac.longitude]);

      const marker = L.marker([fac.latitude, fac.longitude], {
        icon: createRiskMarkerIcon(fac.riskLevel, fac.hasOpenViolation),
      });

      const riskStyle = RISK_STYLES[fac.riskLevel] ?? RISK_STYLES.LOW;
      const violationBadge = fac.hasOpenViolation
        ? '<span style="color:#dc2626;font-weight:700;">Có vi phạm chưa khắc phục</span>'
        : '<span style="color:#16a34a;font-weight:600;">Không có vi phạm mở</span>';

      const popupContent = `
        <div style="font-family:sans-serif;min-width:225px;padding:4px;">
          <h4 style="margin:0 0 6px 0;font-size:14px;font-weight:700;color:#1e293b;">
            ${escapeHtml(fac.name)}
          </h4>
          <p style="margin:0 0 4px 0;font-size:12px;color:#475569;">
            <b>Mã cơ sở:</b> ${escapeHtml(fac.code)}
          </p>
          <p style="margin:0 0 4px 0;font-size:12px;color:#475569;">
            <b>Địa chỉ:</b> ${escapeHtml(formatLocation(fac))}
          </p>
          <p style="margin:0 0 4px 0;font-size:12px;">
            <b>Điểm rủi ro:</b>
            <span style="color:${riskStyle.badgeColor};font-weight:700;">
              ${fac.riskScore}/100 (${riskStyle.label})
            </span>
          </p>
          <p style="margin:0 0 10px 0;font-size:12px;">
            <b>Trạng thái vi phạm:</b> ${violationBadge}
          </p>
          <a href="/facilities/${encodeURIComponent(fac.id)}"
             data-facility-link="${escapeHtml(fac.id)}"
             style="display:inline-block;background:#1d4ed8;color:#fff;text-decoration:none;padding:5px 10px;border-radius:4px;font-size:12px;font-weight:600;">
            Chi tiết cơ sở &rarr;
          </a>
        </div>
      `;

      marker.bindPopup(popupContent);
      marker.on('popupopen', (event) => {
        const popupEl = event.popup.getElement();
        const link = popupEl?.querySelector<HTMLAnchorElement>('a[data-facility-link]');
        if (link && onSelectRef.current) {
          link.onclick = (clickEvent) => {
            clickEvent.preventDefault();
            onSelectRef.current?.(fac.id);
          };
        }
      });

      markersLayer.addLayer(marker);
    });

    if (coords.length > 0) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 14 });
    }
  }, [facilities]);

  return (
    <div
      ref={mapContainerRef}
      className="w-full h-full min-h-[550px] rounded-lg shadow-inner border border-slate-200 z-0"
    />
  );
}
