import { z } from "zod";

/**
 * Settings from the environment. Read them only through `config()`; blank
 * values count as unset. Every variable is in docs/configuration.md.
 */
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());
const withDefault = <T extends z.ZodType>(schema: T, fallback: z.input<T>) =>
  z.preprocess(blankToUndefined, schema.default(fallback as never));

const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => new URL(value).pathname === "/", "must be an address without a path")
  .transform((value) => new URL(value).origin);

const schema = z
  .object({
    NODE_ENV: withDefault(z.enum(["development", "test", "production"]), "production"),
    /** all: web server and worker; web; worker; migrate: apply migrations, then exit. */
    APP_ROLE: withDefault(z.enum(["all", "web", "worker", "migrate"]), "all"),
    PORT: withDefault(z.coerce.number().int().min(1).max(65535), 3000),
    HOST: withDefault(z.string(), "0.0.0.0"),
    /** The membership app. People sign in here for both apps; passkeys belong to this domain. */
    APP_URL: origin,
    /** The admin app: another host. */
    ADMIN_URL: origin,
    APP_NAME: withDefault(z.string().min(1).max(60), "Twinebrook"),
    DATABASE_URL: z.string().min(1),
    DATABASE_POOL_SIZE: withDefault(z.coerce.number().int().min(1).max(200), 10),
    /** Signs sessions. At least 32 characters. */
    AUTH_SECRET: z.string().min(32),
    /** smtp://user:password@host:587 or smtps://…:465 */
    SMTP_URL: z.url({ protocol: /^smtps?$/ }),
    /** Sender of every email, e.g. Twinebrook <community@example.org> */
    MAIL_FROM: z.string().min(3),
    /** Reverse proxies in front of the app that append to X-Forwarded-For. */
    TRUST_PROXY: withDefault(z.coerce.number().int().min(0).max(10), 0),
    /** Decides which calendar day it is, for due dates and reminders. */
    TIME_ZONE: withDefault(
      z.string().refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      }, "must be a time zone such as Europe/Berlin"),
      "Europe/Berlin",
    ),
    WEB_DIST_DIR: optional(z.string()),
    ADMIN_DIST_DIR: optional(z.string()),
    MIGRATIONS_DIR: optional(z.string()),
    WORKER_HEARTBEAT_FILE: optional(z.string()),
  })
  .superRefine((value, ctx) => {
    // Cookies are shared across ports on the same hostname.
    if (new URL(value.APP_URL).hostname === new URL(value.ADMIN_URL).hostname)
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_URL"],
        message: "must have a different hostname from APP_URL",
      });
    if (value.NODE_ENV !== "production") return;
    if (value.AUTH_SECRET.startsWith("development-only"))
      ctx.addIssue({ code: "custom", path: ["AUTH_SECRET"], message: "is the example value" });
    for (const key of ["APP_URL", "ADMIN_URL"] as const)
      if (!value[key].startsWith("https:"))
        ctx.addIssue({ code: "custom", path: [key], message: "must use https" });
  });

export type Config = z.infer<typeof schema>;
let current: Config | undefined;

export function config(): Config {
  if (!current) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
      throw new Error(`Invalid settings:\n  ${problems.join("\n  ")}`);
    }
    current = parsed.data;
  }
  return current;
}

export const isSecure = () => config().APP_URL.startsWith("https:");
