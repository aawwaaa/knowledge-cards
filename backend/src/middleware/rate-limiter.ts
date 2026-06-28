import { Context, Next } from 'hono';

interface RateLimiterConfig {
  windowMs: number;
  max: number;
  whitelist?: string[];
}

export function rateLimiter(config: RateLimiterConfig) {
  const hits = new Map<string, number[]>();
  const { windowMs, max, whitelist = [] } = config;

  return async (c: Context, next: Next) => {
    const ip = c.req.header('x-forwarded-for') ||
               c.req.raw.headers.get('x-forwarded-for') ||
               c.req.raw.url || // fallback - Hono may not have .ip directly
               'unknown';

    // Handle comma-separated x-forwarded-for
    const clientIp = ip.split(',')[0].trim();

    if (whitelist.includes(clientIp)) {
      return next();
    }

    const now = Date.now();
    const timestamps = (hits.get(clientIp) || []).filter(t => now - t < windowMs);
    timestamps.push(now);
    hits.set(clientIp, timestamps);

    // Cleanup old entries periodically
    if (hits.size > 10000) {
      for (const [ip, ts] of hits.entries()) {
        if (ts.length === 0 || (now - ts[ts.length - 1]) > windowMs * 2) {
          hits.delete(ip);
        }
      }
    }

    const remaining = Math.max(0, max - timestamps.length);

    // Set rate limit headers
    c.res.headers.set('X-RateLimit-Limit', String(max));
    c.res.headers.set('X-RateLimit-Remaining', String(remaining));
    c.res.headers.set('X-RateLimit-Reset', String(Math.ceil((now + windowMs) / 1000)));

    if (timestamps.length > max) {
      c.res.headers.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      return c.json({
        error: 'RATE_LIMITED',
        message: '请求过于频繁，请稍后再试',
      }, 429);
    }

    await next();
  };
}

export type { RateLimiterConfig };
