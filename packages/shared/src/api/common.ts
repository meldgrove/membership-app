import { z } from "zod";
import { DIMENSIONS, LOCALES } from "../dimensions";

export const idSchema = z.uuid();

/** Every error response: `{ error: { code, message, fields? } }`. Messages are shown to people. */
export const errorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

/** Optional text: blank becomes null. */
export const nullableText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max).nullable(),
  );

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const okSchema = z.object({ ok: z.literal(true) });

export type Page<T> = { items: T[]; total: number };

export const localeSchema = z.enum(LOCALES);
export const dimensionSchema = z.enum(DIMENSIONS);
export const localizedSchema = (max: number) =>
  z.object({ de: z.string().trim().min(1).max(max), en: z.string().trim().min(1).max(max) });
/** A calendar date, YYYY-MM-DD. */
export const dateSchema = z.iso.date();
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
