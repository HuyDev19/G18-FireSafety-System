import jsQR from 'jsqr';
import { normalizePdfHash, PDF_HASH_PARAM } from '../inspections/pc03/verification';

/**
 * Tách chuỗi SHA-256 (64 ký tự hex) từ nội dung giải mã QR:
 * - Hỗ trợ đường dẫn đầy đủ (VD: https://.../tra-cuu?pdfHash=<64-hex>)
 * - Hỗ trợ chuỗi SHA-256 thuần.
 */
export function extractPdfHashFromQrText(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const direct = normalizePdfHash(trimmed);
  if (direct) return direct;

  try {
    const url = new URL(trimmed);
    const param = url.searchParams.get(PDF_HASH_PARAM);
    if (param) return normalizePdfHash(param);
  } catch {
    // Không phải URL hợp lệ, thử khớp query string hoặc chuỗi 64 hex
  }

  const queryMatch = new RegExp(`[?&]${PDF_HASH_PARAM}=([0-9a-fA-F]{64})`).exec(trimmed);
  if (queryMatch) return normalizePdfHash(queryMatch[1]);

  const hexMatch = /\b([0-9a-fA-F]{64})\b/.exec(trimmed);
  if (hexMatch) return normalizePdfHash(hexMatch[1]);

  return null;
}

/**
 * Giải mã QR từ khung hình <video> đang chạy camera.
 */
export function decodeQrFromVideoFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
): string | null {
  if (video.readyState < video.HAVE_ENOUGH_DATA) return null;
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;

  const maxDim = 720;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.round(width * scale);
  const targetH = Math.round(height * scale);

  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, targetW, targetH);
  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  const result = jsQR(imageData.data, targetW, targetH, { inversionAttempts: 'dontInvert' });
  return result?.data ?? null;
}

/**
 * Giải mã QR trực tiếp từ file ảnh người dùng tải lên (không gửi ảnh lên máy chủ).
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc tệp ảnh đã chọn.'));
      el.src = objectUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const result = jsQR(imageData.data, targetW, targetH, { inversionAttempts: 'attemptBoth' });
    return result?.data ?? null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
