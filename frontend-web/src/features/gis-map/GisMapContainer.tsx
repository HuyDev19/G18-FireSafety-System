import { useCallback, useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { clusterFacilitiesByPixels, type GisCluster } from './gisClustering';
import { GisHeatmapLayer } from './gisHeatmap';
import { isFacilityOverdue, type GisFacilityPoint } from './gisMap.types';

export type { GisFacilityPoint };

export type GisMapMode = 'markers' | 'heatmap';

interface GisMapContainerProps {
  facilities: GisFacilityPoint[];
  mapMode?: GisMapMode;
  clusteringEnabled?: boolean;
  focusedFacility?: { id: string; seq: number } | null;
  center?: [number, number];
  zoom?: number;
  onSelectFacility?: (facilityId: string) => void;
}

const RISK_STYLES = {
  HIGH: { color: '#dc2626', ring: 'rgba(220,38,38,0.28)', label: 'NGUY CƠ CAO', badgeColor: '#dc2626' },
  MEDIUM: { color: '#f59e0b', ring: 'rgba(245,158,11,0.32)', label: 'NGUY CƠ TRUNG BÌNH', badgeColor: '#d97706' },
  LOW: { color: '#16a34a', ring: 'rgba(22,163,74,0.28)', label: 'NGUY CƠ THẤP', badgeColor: '#16a34a' },
} as const;

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getRiskGlyphSvg(riskLevel: GisFacilityPoint['riskLevel']): string {
  if (riskLevel === 'HIGH') {
    // Khiên cảnh báo (Shield Alert)
    return `
      <path d="M18 9.2L23.2 11.4V15.4C23.2 18.8 20.9 21.6 18 22.8C15.1 21.6 12.8 18.8 12.8 15.4V11.4L18 9.2Z" stroke="#ffffff" stroke-width="1.7" stroke-linejoin="round"/>
      <line x1="18" y1="13.2" x2="18" y2="16.8" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="18" cy="19.3" r="0.95" fill="#ffffff"/>
    `;
  }
  if (riskLevel === 'MEDIUM') {
    // Tòa nhà / Cơ sở (Building)
    return `
      <rect x="13.2" y="10.2" width="9.6" height="11.8" rx="1.2" stroke="#ffffff" stroke-width="1.7" stroke-linejoin="round"/>
      <line x1="15.8" y1="13.2" x2="16.8" y2="13.2" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round"/>
      <line x1="19.2" y1="13.2" x2="20.2" y2="13.2" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round"/>
      <line x1="15.8" y1="16.2" x2="16.8" y2="16.2" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round"/>
      <line x1="19.2" y1="16.2" x2="20.2" y2="16.2" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M16.6 22V19.2H19.4V22" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
    `;
  }
  // Khiên dấu tick an toàn (Shield Check)
  return `
    <path d="M18 9.2L23.2 11.4V15.4C23.2 18.8 20.9 21.6 18 22.8C15.1 21.6 12.8 18.8 12.8 15.4V11.4L18 9.2Z" stroke="#ffffff" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M15.4 16L17.2 17.8L20.8 14.2" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `;
}

function createRiskMarkerIcon(
  riskLevel: GisFacilityPoint['riskLevel'],
  hasOpenViolation?: boolean,
) {
  const { color } = RISK_STYLES[riskLevel] ?? RISK_STYLES.LOW;

  const violationBadge = hasOpenViolation
    ? `<circle cx="29" cy="7" r="6" fill="#ffffff" />
       <circle cx="29" cy="7" r="4.8" fill="#b91c1c" />
       <text x="29" y="10.2" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="8.5" font-weight="800">!</text>`
    : '';

  const html = `
    <div style="position:relative;width:36px;height:42px;cursor:pointer;filter:drop-shadow(0 2px 4px rgba(15,23,42,0.34));">
      <svg width="36" height="42" viewBox="0 0 36 42" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M18 40C18 40 31 27.6 31 16.5C31 9.044 25.18 3 18 3C10.82 3 5 9.044 5 16.5C5 27.6 18 40 18 40Z" fill="${color}" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>
        ${getRiskGlyphSvg(riskLevel)}
        ${violationBadge}
      </svg>
    </div>
  `;

  return L.divIcon({
    className: 'pccc-gis-marker',
    html,
    iconSize: [36, 42],
    iconAnchor: [18, 40],
    popupAnchor: [0, -36],
  });
}

function createHeatmapDotIcon(riskLevel: GisFacilityPoint['riskLevel']) {
  const { color } = RISK_STYLES[riskLevel] ?? RISK_STYLES.LOW;
  const html = `
    <div style="
      width: 10px;
      height: 10px;
      border-radius: 9999px;
      background-color: ${color};
      border: 2px solid #ffffff;
      box-shadow: 0 1px 3px rgba(15,23,42,0.45);
      cursor: pointer;
    "></div>
  `;

  return L.divIcon({
    className: 'pccc-gis-heatmap-dot',
    html,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
    popupAnchor: [0, -8],
  });
}

function createClusterIcon(cluster: GisCluster) {
  const style = RISK_STYLES[cluster.highestRisk] ?? RISK_STYLES.LOW;
  const count = cluster.items.length;
  const size = count >= 20 ? 46 : count >= 10 ? 40 : 34;

  const html = `
    <div style="
      width: ${size}px;
      height: ${size}px;
      border-radius: 9999px;
      background-color: ${style.color};
      border: 3px solid #ffffff;
      box-shadow: 0 0 0 5px ${style.ring}, 0 2px 8px rgba(15,23,42,0.28);
      color: #ffffff;
      font-family: sans-serif;
      font-weight: 700;
      font-size: ${count >= 100 ? 12 : 13}px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    ">
      ${count}
    </div>
  `;

  return L.divIcon({
    className: 'pccc-gis-cluster',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function formatLocation(fac: GisFacilityPoint): string {
  if (fac.address) {
    return fac.district ? `${fac.address}, ${fac.district}` : fac.address;
  }
  return [fac.ward, fac.district].filter(Boolean).join(', ') || 'TP. Hồ Chí Minh';
}

function formatInspectionDue(fac: GisFacilityPoint): string {
  if (!fac.nextInspectionDue) {
    return '<span style="color:#64748b;">Chưa có lịch kế tiếp</span>';
  }
  const dueDate = new Date(fac.nextInspectionDue);
  if (Number.isNaN(dueDate.getTime())) {
    return '<span style="color:#64748b;">Chưa xác định</span>';
  }
  const formatted = dateFormatter.format(dueDate);
  if (isFacilityOverdue(fac)) {
    return `<span style="color:#dc2626;font-weight:700;">Quá hạn (${formatted})</span>`;
  }
  return `<span style="color:#334155;font-weight:500;">${formatted}</span>`;
}

export function GisMapContainer({
  facilities,
  mapMode = 'markers',
  clusteringEnabled = true,
  focusedFacility = null,
  center = [10.7769, 106.7009],
  zoom = 12,
  onSelectFacility,
}: GisMapContainerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const heatmapLayerRef = useRef<GisHeatmapLayer | null>(null);
  const markerByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const pendingPopupIdRef = useRef<string | null>(null);
  const facilitiesRef = useRef<GisFacilityPoint[]>(facilities);
  const mapModeRef = useRef<GisMapMode>(mapMode);
  const clusteringRef = useRef<boolean>(clusteringEnabled);
  const onSelectRef = useRef(onSelectFacility);

  facilitiesRef.current = facilities;
  mapModeRef.current = mapMode;
  clusteringRef.current = clusteringEnabled;
  onSelectRef.current = onSelectFacility;

  const renderMarkers = useCallback(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    markerByIdRef.current.clear();

    const isHeatmapMode = mapModeRef.current === 'heatmap';
    const nodes = clusterFacilitiesByPixels(map, facilitiesRef.current, {
      enabled: !isHeatmapMode && clusteringRef.current,
      cellSizePx: 64,
      maxClusterZoom: 14,
    });

    for (const node of nodes) {
      if (node.type === 'cluster') {
        const { cluster } = node;
        const clusterMarker = L.marker([cluster.latitude, cluster.longitude], {
          icon: createClusterIcon(cluster),
        });

        const summaryParts: string[] = [];
        if (cluster.highCount > 0) summaryParts.push(`${cluster.highCount} Cao`);
        if (cluster.mediumCount > 0) summaryParts.push(`${cluster.mediumCount} TB`);
        if (cluster.lowCount > 0) summaryParts.push(`${cluster.lowCount} Thấp`);

        clusterMarker.bindTooltip(
          `<div style="font-family:sans-serif;font-size:12px;line-height:1.4;">
            <strong>${cluster.items.length} cơ sở PCCC</strong><br/>
            <span>${summaryParts.join(' · ')}</span>
            ${
              cluster.openViolationCount > 0
                ? `<br/><span style="color:#dc2626;font-weight:600;">${cluster.openViolationCount} cơ sở có vi phạm mở</span>`
                : ''
            }
          </div>`,
          { direction: 'top', offset: [0, -14] },
        );

        clusterMarker.on('click', () => {
          const bounds = L.latLngBounds(
            cluster.items.map((item) => [item.latitude, item.longitude] as [number, number]),
          );
          const nextZoom = Math.min(16, map.getZoom() + 2);
          if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
            map.setView([cluster.latitude, cluster.longitude], nextZoom, { animate: true });
          } else {
            map.fitBounds(bounds, { padding: [48, 48], maxZoom: nextZoom });
          }
        });

        markersLayer.addLayer(clusterMarker);
        continue;
      }

      const fac = node.facility;
      const marker = L.marker([fac.latitude, fac.longitude], {
        icon: isHeatmapMode
          ? createHeatmapDotIcon(fac.riskLevel)
          : createRiskMarkerIcon(fac.riskLevel, fac.hasOpenViolation),
      });

      const riskStyle = RISK_STYLES[fac.riskLevel] ?? RISK_STYLES.LOW;
      const violationBadge = fac.hasOpenViolation
        ? '<span style="color:#dc2626;font-weight:700;">Có vi phạm chưa khắc phục</span>'
        : '<span style="color:#16a34a;font-weight:600;">Không có vi phạm mở</span>';

      const popupContent = `
        <div style="font-family:sans-serif;min-width:240px;padding:4px;">
          <h4 style="margin:0 0 6px 0;font-size:14px;font-weight:700;color:#0d3b6e;">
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
          <p style="margin:0 0 4px 0;font-size:12px;">
            <b>Trạng thái vi phạm:</b> ${violationBadge}
          </p>
          <p style="margin:0 0 10px 0;font-size:12px;">
            <b>Hạn kiểm tra kế tiếp:</b> ${formatInspectionDue(fac)}
          </p>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <a href="/facilities/${encodeURIComponent(fac.id)}"
               data-facility-link="${escapeHtml(fac.id)}"
               style="display:inline-block;background:#0d3b6e;color:#fff;text-decoration:none;padding:6px 12px;border-radius:6px;font-size:12px;font-weight:600;">
              Xem hồ sơ chi tiết &rarr;
            </a>
            <a href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(`${fac.latitude},${fac.longitude}`)}&amp;travelmode=driving"
               target="_blank"
               rel="noopener noreferrer"
               style="display:inline-block;background:#ffffff;color:#0d3b6e;border:1px solid #cbd5e1;text-decoration:none;padding:5px 10px;border-radius:6px;font-size:12px;font-weight:600;">
              Chỉ đường &#8599;
            </a>
          </div>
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

      markerByIdRef.current.set(fac.id, marker);
      markersLayer.addLayer(marker);
    }

    if (pendingPopupIdRef.current) {
      const targetMarker = markerByIdRef.current.get(pendingPopupIdRef.current);
      if (targetMarker) {
        pendingPopupIdRef.current = null;
        targetMarker.openPopup();
      }
    }
  }, []);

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
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | Hệ thống PCCC G1.8',
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = markersLayer;

    const handleZoomEnd = () => {
      renderMarkers();
    };
    const handleMoveEnd = () => {
      if (pendingPopupIdRef.current) {
        renderMarkers();
      }
    };
    map.on('zoomend', handleZoomEnd);
    map.on('moveend', handleMoveEnd);

    return () => {
      map.off('zoomend', handleZoomEnd);
      map.off('moveend', handleMoveEnd);
      if (heatmapLayerRef.current) {
        map.removeLayer(heatmapLayerRef.current);
        heatmapLayerRef.current = null;
      }
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, [renderMarkers]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const coords: [number, number][] = facilities
      .filter(
        (fac) =>
          typeof fac.latitude === 'number' &&
          typeof fac.longitude === 'number' &&
          !Number.isNaN(fac.latitude) &&
          !Number.isNaN(fac.longitude),
      )
      .map((fac) => [fac.latitude, fac.longitude]);

    renderMarkers();

    if (heatmapLayerRef.current) {
      heatmapLayerRef.current.setPoints(facilities);
    }

    if (coords.length > 0 && !pendingPopupIdRef.current) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 14 });
    }
  }, [facilities, renderMarkers]);

  useEffect(() => {
    renderMarkers();
  }, [clusteringEnabled, renderMarkers]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const showHeatmap = mapMode === 'heatmap';
    if (showHeatmap) {
      if (!heatmapLayerRef.current) {
        heatmapLayerRef.current = new GisHeatmapLayer(facilitiesRef.current, 42);
      } else {
        heatmapLayerRef.current.setPoints(facilitiesRef.current);
      }
      if (!map.hasLayer(heatmapLayerRef.current)) {
        heatmapLayerRef.current.addTo(map);
      }
    } else if (heatmapLayerRef.current && map.hasLayer(heatmapLayerRef.current)) {
      map.removeLayer(heatmapLayerRef.current);
    }

    renderMarkers();
  }, [mapMode, renderMarkers]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !focusedFacility) return;

    const target = facilitiesRef.current.find((item) => item.id === focusedFacility.id);
    if (
      !target ||
      typeof target.latitude !== 'number' ||
      typeof target.longitude !== 'number' ||
      Number.isNaN(target.latitude) ||
      Number.isNaN(target.longitude)
    ) {
      return;
    }

    pendingPopupIdRef.current = target.id;
    const existingMarker = markerByIdRef.current.get(target.id);
    if (map.getZoom() >= 15 && existingMarker) {
      map.panTo([target.latitude, target.longitude], { animate: true });
      pendingPopupIdRef.current = null;
      existingMarker.openPopup();
    } else {
      map.flyTo([target.latitude, target.longitude], 16, { duration: 0.7 });
    }
  }, [focusedFacility]);

  return (
    <div
      ref={mapContainerRef}
      className="w-full h-full min-h-[550px] rounded-lg shadow-inner border border-slate-200 z-0"
    />
  );
}
