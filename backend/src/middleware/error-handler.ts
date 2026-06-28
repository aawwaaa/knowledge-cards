import { Context } from 'hono';

export class HTTPError extends Error {
  constructor(
    public status: number,
    public error: string,
    message: string,
  ) {
    super(message);
    this.name = 'HTTPError';
  }
}

export function errorHandler(err: Error, c: Context) {
  if (err instanceof HTTPError) {
    return c.json({ error: err.error, message: err.message }, err.status as Parameters<typeof c.json>[1]);
  }

  console.error('Unhandled error:', err);

  // Don't leak stack traces in production
  return c.json({
    error: 'INTERNAL_ERROR',
    message: '服务器内部错误',
  }, 500);
}
