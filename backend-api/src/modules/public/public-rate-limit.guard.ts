import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_MAX_REQUESTS = 30;
const DEFAULT_WINDOW_MS = 60_000;
const MAX_TRACKED_IPS = 5000;

@Injectable()
export class PublicRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitEntry>();

  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const request = http.getRequest<{
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
      socket?: { remoteAddress?: string };
    }>();
    const response = http.getResponse<{
      setHeader?: (name: string, value: string | number) => void;
    }>();

    const maxRequests = this.parsePositiveInt(
      this.configService.get<string | number>('PUBLIC_RATE_LIMIT_MAX'),
      DEFAULT_MAX_REQUESTS,
    );
    const windowMs = this.parsePositiveInt(
      this.configService.get<string | number>('PUBLIC_RATE_LIMIT_WINDOW_MS'),
      DEFAULT_WINDOW_MS,
    );

    const now = Date.now();
    this.pruneExpiredEntries(now);

    const ip = this.resolveClientIp(request);
    const existing = this.buckets.get(ip);

    if (!existing || existing.resetAt <= now) {
      const resetAt = now + windowMs;
      this.buckets.set(ip, { count: 1, resetAt });
      this.setHeaders(response, maxRequests, Math.max(0, maxRequests - 1), resetAt);
      return true;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      this.setHeaders(response, maxRequests, 0, existing.resetAt);
      response?.setHeader?.('Retry-After', retryAfterSeconds);
      throw new HttpException(
        `Bạn đã gửi quá nhiều yêu cầu tra cứu công khai (tối đa ${maxRequests} lần/phút). Vui lòng thử lại sau ${retryAfterSeconds} giây.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    existing.count += 1;
    this.setHeaders(
      response,
      maxRequests,
      Math.max(0, maxRequests - existing.count),
      existing.resetAt,
    );
    return true;
  }

  private resolveClientIp(request: {
    ip?: string;
    headers?: Record<string, string | string[] | undefined>;
    socket?: { remoteAddress?: string };
  }): string {
    const forwarded = request.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    if (Array.isArray(forwarded) && forwarded.length > 0 && forwarded[0]) {
      return forwarded[0].split(',')[0].trim();
    }
    return request.ip || request.socket?.remoteAddress || 'unknown';
  }

  private setHeaders(
    response: { setHeader?: (name: string, value: string | number) => void } | undefined,
    limit: number,
    remaining: number,
    resetAt: number,
  ): void {
    if (!response?.setHeader) {
      return;
    }
    response.setHeader('X-RateLimit-Limit', limit);
    response.setHeader('X-RateLimit-Remaining', remaining);
    response.setHeader('X-RateLimit-Reset', Math.ceil(resetAt / 1000));
  }

  private parsePositiveInt(raw: string | number | undefined, fallback: number): number {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return Math.floor(raw);
    }
    if (typeof raw === 'string') {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
    return fallback;
  }

  private pruneExpiredEntries(now: number): void {
    if (this.buckets.size < MAX_TRACKED_IPS) {
      return;
    }
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}
