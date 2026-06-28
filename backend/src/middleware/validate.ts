import { Context, Next } from 'hono';
import { ZodSchema, ZodError } from 'zod';

type ValidationTarget = 'json' | 'query' | 'param';

export function validate(schema: ZodSchema, target: ValidationTarget = 'json') {
  return async (c: Context, next: Next) => {
    let data: unknown;

    switch (target) {
      case 'json':
        data = await c.req.json();
        break;
      case 'query':
        data = c.req.query();
        break;
      case 'param':
        data = c.req.param();
        break;
    }

    const result = schema.safeParse(data);
    if (!result.success) {
      const zodError = result.error as ZodError;
      const message = zodError.errors.map(e => `${e.path.join('.')}: ${e.message}`).join('; ');
      return c.json({ error: 'VALIDATION_ERROR', message }, 400);
    }

    // Store validated data for downstream handlers
    c.set('validated', result.data);
    await next();
  };
}
