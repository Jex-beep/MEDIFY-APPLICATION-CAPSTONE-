/** Hand-written guards for rows coming back from the server (never trusted, plan D10). */
export type Row = Readonly<Record<string, unknown>>;

export function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A non-empty string, or undefined. */
export function str(row: Row, key: string): string | undefined {
  const value = row[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** A string (possibly empty) or null; undefined when the field is missing or of another type. */
export function nullableStr(row: Row, key: string): string | null | undefined {
  const value = row[key];
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

/** A valid date from an ISO string, or undefined. */
export function date(row: Row, key: string): Date | undefined {
  const value = row[key];
  if (typeof value !== 'string') return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * For nullable timestamps: null and absent give `null`; a valid ISO string gives the Date;
 * anything else gives undefined, which callers treat as an invalid row.
 */
export function nullableDate(row: Row, key: string): Date | null | undefined {
  const value = row[key];
  if (value === null || value === undefined) return null;
  return date(row, key);
}

export function bool(row: Row, key: string): boolean | undefined {
  const value = row[key];
  return typeof value === 'boolean' ? value : undefined;
}

/** "08:00:00" or "08:00" → "08:00"; undefined for anything else. */
export function hhmm(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::\d{2}(?:\.\d+)?)?$/.exec(value);
  return match ? `${match[1]}:${match[2]}` : undefined;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

export const PRIORITIES = ['low', 'medium', 'high'] as const;
export const PERIODS = ['morning', 'afternoon', 'evening'] as const;

const MEALS = { before_meal: 'beforeMeal', after_meal: 'afterMeal', none: 'none' } as const;

export function mealFrom(value: unknown): 'beforeMeal' | 'afterMeal' | 'none' | undefined {
  return typeof value === 'string' && value in MEALS
    ? MEALS[value as keyof typeof MEALS]
    : undefined;
}
