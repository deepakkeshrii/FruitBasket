import type { z } from 'zod';

/**
 * Parse untrusted input with a Zod schema. Throws ZodError (-> 400 with field details) on failure.
 * Controllers call this for body, query and params so services only ever see validated data.
 */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  return schema.parse(data);
}
