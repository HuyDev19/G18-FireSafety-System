import L from 'leaflet';
import type { RiskLevelCode } from '../../types/pccc.types';
import type { GisFacilityPoint } from './gisMap.types';

export interface GisCluster {
  id: string;
  latitude: number;
  longitude: number;
  items: GisFacilityPoint[];
  highestRisk: RiskLevelCode;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  openViolationCount: number;
}

export type GisRenderNode =
  | { type: 'single'; facility: GisFacilityPoint }
  | { type: 'cluster'; cluster: GisCluster };

const RISK_PRIORITY: Record<RiskLevelCode, number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

/**
 * Gom cụm marker theo lưới không gian pixel O(N) theo mức zoom hiện tại của bản đồ.
 * Thiết kế mượt cho 50–1.000+ cơ sở mà không phụ thuộc plugin ngoài.
 */
export function clusterFacilitiesByPixels(
  map: L.Map,
  facilities: GisFacilityPoint[],
  options: {
    enabled: boolean;
    cellSizePx?: number;
    maxClusterZoom?: number;
  },
): GisRenderNode[] {
  const valid = facilities.filter(
    (fac) =>
      typeof fac.latitude === 'number' &&
      typeof fac.longitude === 'number' &&
      !Number.isNaN(fac.latitude) &&
      !Number.isNaN(fac.longitude),
  );

  const zoom = map.getZoom();
  const cellSize = options.cellSizePx ?? 64;
  const maxClusterZoom = options.maxClusterZoom ?? 14;

  if (!options.enabled || zoom > maxClusterZoom || valid.length <= 1) {
    return valid.map((facility) => ({ type: 'single', facility }));
  }

  const buckets = new Map<string, GisFacilityPoint[]>();
  for (const fac of valid) {
    const pt = map.project([fac.latitude, fac.longitude], zoom);
    const gx = Math.floor(pt.x / cellSize);
    const gy = Math.floor(pt.y / cellSize);
    const key = `${gx}:${gy}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(fac);
    } else {
      buckets.set(key, [fac]);
    }
  }

  const nodes: GisRenderNode[] = [];
  for (const [key, items] of buckets.entries()) {
    if (items.length === 1) {
      nodes.push({ type: 'single', facility: items[0] });
      continue;
    }

    let latSum = 0;
    let lngSum = 0;
    let highestRisk: RiskLevelCode = 'LOW';
    let highCount = 0;
    let mediumCount = 0;
    let lowCount = 0;
    let openViolationCount = 0;

    for (const item of items) {
      latSum += item.latitude;
      lngSum += item.longitude;
      if (RISK_PRIORITY[item.riskLevel] > RISK_PRIORITY[highestRisk]) {
        highestRisk = item.riskLevel;
      }
      if (item.riskLevel === 'HIGH') highCount += 1;
      else if (item.riskLevel === 'MEDIUM') mediumCount += 1;
      else lowCount += 1;
      if (item.hasOpenViolation) openViolationCount += 1;
    }

    nodes.push({
      type: 'cluster',
      cluster: {
        id: `cluster-${key}`,
        latitude: latSum / items.length,
        longitude: lngSum / items.length,
        items,
        highestRisk,
        highCount,
        mediumCount,
        lowCount,
        openViolationCount,
      },
    });
  }

  return nodes;
}
