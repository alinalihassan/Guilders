type Check<T> = (value: unknown) => T | undefined;

export const text: Check<string> = (value) => (typeof value === "string" ? value : undefined);
export const number: Check<number> = (value) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
export const boolean: Check<boolean> = (value) => (typeof value === "boolean" ? value : undefined);

/** A day that exists, as 2026-12-31. */
export const day: Check<string> = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : undefined;
};

/** A month, as 2026-12. */
export const yearMonth: Check<string> = (value) =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : undefined;

export const oneOf =
  <const T extends string>(...options: T[]): Check<T> =>
  (value) =>
    options.find((option) => option === value);

/** Reads what a page keeps in its address, leaving out what makes no sense. */
export function searchParams<T extends Record<string, unknown>>(checks: {
  [Key in keyof T]: Check<T[Key]>;
}) {
  return (search: Record<string, unknown>): Partial<T> => {
    const found: Partial<T> = {};
    for (const key in checks) {
      const value = checks[key](search[key]);
      if (value !== undefined) found[key] = value;
    }
    return found;
  };
}
