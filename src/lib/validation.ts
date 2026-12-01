import { z } from 'zod'

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(64, 'Username is too long')
  .regex(/^[a-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore')

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(512, 'Password is too long')

/** Mantine form validator helper: returns the first zod error message or null. */
export function zodField(schema: z.ZodType) {
  return (value: unknown) => {
    const r = schema.safeParse(value)
    return r.success ? null : (r.error.issues[0]?.message ?? 'Invalid value')
  }
}
