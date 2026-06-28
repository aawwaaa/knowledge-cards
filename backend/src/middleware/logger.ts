import { Context, Next } from 'hono';
import pino from 'pino';

const logger = pino({
  transport: process.env.NODE_ENV !== 'production'
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined,
  level: process.env.LOG_LEVEL || 'info',
});

export function pinoLogger(c: Context, next: Next) {
  const start = Date.now();
  const method = c.req.method;
  const url = c.req.url;

  return next().then(() => {
    const ms = Date.now() - start;
    logger.info({ method, url, status: c.res.status, ms }, `${method} ${url} ${c.res.status} ${ms}ms`);
  });
}

export { logger };
