import L from 'leaflet';
import type { GisFacilityPoint } from './gisMap.types';

const HEATMAP_SCALE = 0.5; // Render ở 1/2 độ phân giải (ít hơn 4 lần pixel) rồi upscale mượt

/**
 * Tạo bảng tra màu 256 mức (Xanh -> Vàng -> Cam -> Đỏ) cho lớp Heatmap rủi ro PCCC.
 */
function buildHeatmapPalette(): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8ClampedArray(256 * 4);

  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, 'rgba(22, 163, 74, 0)');
  grad.addColorStop(0.25, 'rgba(22, 163, 74, 0.55)');
  grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.72)');
  grad.addColorStop(0.75, 'rgba(234, 88, 12, 0.85)');
  grad.addColorStop(1.0, 'rgba(220, 38, 38, 0.92)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 1);
  return ctx.getImageData(0, 0, 256, 1).data;
}

/**
 * Lớp Heatmap rủi ro viết bằng Canvas thuần trên Leaflet (0 dependency ngoài).
 * Đồng bộ trực tiếp với Leaflet `zoomanim` (60fps) + offscreen half-res canvas để không trễ khi thu phóng.
 */
export class GisHeatmapLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private offscreen: HTMLCanvasElement | null = null;
  private points: GisFacilityPoint[] = [];
  private palette: Uint8ClampedArray | null = null;
  private radiusPx: number;
  private rafId: number | null = null;

  constructor(points: GisFacilityPoint[] = [], radiusPx = 40) {
    super();
    this.points = points;
    this.radiusPx = radiusPx;
  }

  setPoints(points: GisFacilityPoint[]): void {
    this.points = points;
    this.scheduleRedraw();
  }

  onAdd(map: L.Map): this {
    if (!this.palette) {
      this.palette = buildHeatmapPalette();
    }
    if (!this.canvas) {
      const animated = map.options.zoomAnimation && L.Browser.any3d;
      const className = animated
        ? 'pccc-gis-heatmap-layer leaflet-layer leaflet-zoom-animated'
        : 'pccc-gis-heatmap-layer leaflet-layer leaflet-zoom-hide';
      const canvas = L.DomUtil.create('canvas', className) as HTMLCanvasElement;
      canvas.style.position = 'absolute';
      canvas.style.top = '0';
      canvas.style.left = '0';
      canvas.style.pointerEvents = 'none';
      this.canvas = canvas;
    }
    if (!this.offscreen) {
      this.offscreen = document.createElement('canvas');
    }

    map.getPanes().overlayPane.appendChild(this.canvas);
    map.on('moveend zoomend viewreset resize', this.scheduleRedraw, this);
    if (map.options.zoomAnimation && L.Browser.any3d) {
      map.on('zoomanim', this.onZoomAnim, this);
    }
    this.redraw();
    return this;
  }

  onRemove(map: L.Map): this {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    map.off('moveend zoomend viewreset resize', this.scheduleRedraw, this);
    map.off('zoomanim', this.onZoomAnim, this);
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    return this;
  }

  private onZoomAnim = (event: L.ZoomAnimEvent): void => {
    const map = this._map;
    const canvas = this.canvas;
    if (!map || !canvas) return;

    const scale = map.getZoomScale(event.zoom);
    const offset = (
      map as L.Map & { _latLngBoundsToNewLayerBounds: (b: L.LatLngBounds, z: number, c: L.LatLng) => L.Bounds }
    )
      ._latLngBoundsToNewLayerBounds(map.getBounds(), event.zoom, event.center)
      .min;

    if (offset) {
      L.DomUtil.setTransform(canvas, offset, scale);
    }
  };

  private scheduleRedraw = (): void => {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.redraw();
    });
  };

  redraw = (): void => {
    const map = this._map;
    const canvas = this.canvas;
    const offscreen = this.offscreen;
    const palette = this.palette;
    if (!map || !canvas || !offscreen || !palette) return;

    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0) return;

    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);
    canvas.style.width = `${size.x}px`;
    canvas.style.height = `${size.y}px`;

    const scaledW = Math.max(1, Math.round(size.x * HEATMAP_SCALE));
    const scaledH = Math.max(1, Math.round(size.y * HEATMAP_SCALE));
    if (canvas.width !== scaledW || canvas.height !== scaledH) {
      canvas.width = scaledW;
      canvas.height = scaledH;
      offscreen.width = scaledW;
      offscreen.height = scaledH;
    }

    const ctx = canvas.getContext('2d');
    const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx || !offCtx) return;

    ctx.clearRect(0, 0, scaledW, scaledH);
    offCtx.clearRect(0, 0, scaledW, scaledH);

    if (this.points.length === 0) return;

    const radius = Math.max(8, Math.round(this.radiusPx * HEATMAP_SCALE));
    for (const fac of this.points) {
      if (
        typeof fac.latitude !== 'number' ||
        typeof fac.longitude !== 'number' ||
        Number.isNaN(fac.latitude) ||
        Number.isNaN(fac.longitude)
      ) {
        continue;
      }

      const pt = map.latLngToContainerPoint([fac.latitude, fac.longitude]);
      const x = pt.x * HEATMAP_SCALE;
      const y = pt.y * HEATMAP_SCALE;
      if (x < -radius || y < -radius || x > scaledW + radius || y > scaledH + radius) {
        continue;
      }

      const intensity = Math.min(1, Math.max(0.22, fac.riskScore / 100));
      const grad = offCtx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(0, 0, 0, ${intensity})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      offCtx.fillStyle = grad;
      offCtx.beginPath();
      offCtx.arc(x, y, radius, 0, Math.PI * 2);
      offCtx.fill();
    }

    const imageData = offCtx.getImageData(0, 0, scaledW, scaledH);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;
      const offset = alpha * 4;
      data[i] = palette[offset];
      data[i + 1] = palette[offset + 1];
      data[i + 2] = palette[offset + 2];
      data[i + 3] = Math.min(210, palette[offset + 3]);
    }
    ctx.putImageData(imageData, 0, 0);
  };
}
