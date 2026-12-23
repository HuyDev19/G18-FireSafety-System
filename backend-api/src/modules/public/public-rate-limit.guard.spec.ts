import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PublicRateLimitGuard } from './public-rate-limit.guard';

function createHttpContext(options: { ip?: string; forwardedFor?: string } = {}) {
  const headers: Record<string, string | number> = {};
  const request = {
    ip: options.ip ?? '127.0.0.1',
    headers: options.forwardedFor
      ? { 'x-forwarded-for': options.forwardedFor }
      : {},
    socket: { remoteAddress: options.ip ?? '127.0.0.1' },
  };
  const response = {
    setHeader: jest.fn((name: string, value: string | number) => {
      headers[name] = value;
    }),
  };

  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;

  return { context, headers, response };
}

describe('PublicRateLimitGuard', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('allows up to 30 requests per minute from the same IP and blocks the 31st with 429', () => {
    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const guard = new PublicRateLimitGuard(config);

    for (let i = 1; i <= 30; i += 1) {
      const { context, headers } = createHttpContext({ ip: '10.10.1.5' });
      expect(guard.canActivate(context)).toBe(true);
      expect(headers['X-RateLimit-Limit']).toBe(30);
      expect(headers['X-RateLimit-Remaining']).toBe(30 - i);
    }

    const blocked = createHttpContext({ ip: '10.10.1.5' });
    let caught: unknown;
    try {
      guard.canActivate(blocked.context);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(HttpException);
    expect((caught as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(blocked.headers['X-RateLimit-Remaining']).toBe(0);
    expect(blocked.headers['Retry-After']).toBeGreaterThanOrEqual(1);
  });

  it('ignores spoofed x-forwarded-for headers and tracks real client IPs independently', () => {
    const config = {
      get: jest.fn((key: string) => (key === 'PUBLIC_RATE_LIMIT_MAX' ? 2 : undefined)),
    } as unknown as ConfigService;
    const guard = new PublicRateLimitGuard(config);

    // Kẻ xấu đổi header X-Forwarded-For nhưng cùng IP thật vẫn bị tính chung bucket và chặn ở lần thứ 3
    expect(
      guard.canActivate(createHttpContext({ ip: '203.0.113.1', forwardedFor: '1.1.1.1' }).context),
    ).toBe(true);
    expect(
      guard.canActivate(createHttpContext({ ip: '203.0.113.1', forwardedFor: '2.2.2.2' }).context),
    ).toBe(true);
    expect(() =>
      guard.canActivate(createHttpContext({ ip: '203.0.113.1', forwardedFor: '3.3.3.3' }).context),
    ).toThrow(HttpException);

    // IP thật khác vẫn được phép gọi bình thường
    expect(guard.canActivate(createHttpContext({ ip: '203.0.113.2' }).context)).toBe(true);
  });

  it('resets the counter once the window expires', () => {
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);

    const config = {
      get: jest.fn((key: string) => {
        if (key === 'PUBLIC_RATE_LIMIT_MAX') return '1';
        if (key === 'PUBLIC_RATE_LIMIT_WINDOW_MS') return '5000';
        return undefined;
      }),
    } as unknown as ConfigService;
    const guard = new PublicRateLimitGuard(config);

    expect(guard.canActivate(createHttpContext({ ip: '192.168.1.9' }).context)).toBe(true);
    expect(() =>
      guard.canActivate(createHttpContext({ ip: '192.168.1.9' }).context),
    ).toThrow(HttpException);

    now += 5001;
    expect(guard.canActivate(createHttpContext({ ip: '192.168.1.9' }).context)).toBe(true);
  });
});
