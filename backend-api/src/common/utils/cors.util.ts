export const DEFAULT_CORS_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
];

/**
 * Phân tích danh sách Origin được phép cho CORS từ biến môi trường `CORS_ORIGINS`
 * (phân tách bằng dấu phẩy). Nếu chưa cấu hình sẽ dùng danh sách dev cục bộ mặc định.
 */
export function parseCorsOrigins(rawOrigins?: string | null): string[] {
  if (!rawOrigins) {
    return [...DEFAULT_CORS_ORIGINS];
  }

  const parsed = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');

  return parsed.length > 0 ? Array.from(new Set(parsed)) : [...DEFAULT_CORS_ORIGINS];
}
