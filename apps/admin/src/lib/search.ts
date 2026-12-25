import { z } from "zod";

/*
 * Filters live in the address. A value that makes no sense is dropped
 * instead of showing an error page.
 */

export const textParam = z
  .union([z.string(), z.number(), z.boolean()])
  .transform((value) => String(value).trim().slice(0, 100) || undefined)
  .optional()
  .catch(undefined);

export const pageParam = z.coerce.number().int().min(2).max(100_000).optional().catch(undefined);

export const choiceParam = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values).optional().catch(undefined);

export const idParam = z.uuid().optional().catch(undefined);
export const dateParam = z.iso.date().optional().catch(undefined);

export const PAGE_SIZE = 50;

/** The API's `limit` and `offset` for a page number from the address. */
export const pageRange = (page: number | undefined, size = PAGE_SIZE) => ({
  limit: size,
  offset: ((page ?? 1) - 1) * size,
});

/** Changes some filters and goes back to the first page. */
export const withFilters = <T extends { page?: number }>(search: T, changes: Partial<T>): T => ({
  ...search,
  page: undefined,
  ...changes,
});
