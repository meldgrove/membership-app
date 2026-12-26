import path from "node:path";
import { Hono, type Env, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { ZodError } from "zod";
import { config } from "../config";
import { auth, AUTH_ROUTES } from "../auth/auth";
import { finishAdminSignIn, resolveAdmin, signOutAdmin, startAdminSignIn } from "../auth/admin";
import { resolvePerson } from "../auth/member";
import { logger } from "../logger";
import { ADMIN_MODULES, MEMBER_MODULES } from "../modules";
import health from "../modules/health";
import { SERVER_ROOT } from "../paths";
import { CLIENT_IP_HEADER, clientIp } from "./client-ip";
import type { AdminEnv, AnyEnv, MemberEnv } from "./env";
import { AppError, zodFieldErrors } from "./errors";
import { requestId, requestLog, sameOrigin } from "./middleware";
import { webApp } from "./static";

/** What both apps share: request ids, logs, security headers and error answers. */
function baseApp<E extends Env & AnyEnv>(name: "member" | "admin") {
  const app = new Hono<E>();
  app.use(
    "*",
    requestId as unknown as MiddlewareHandler<E>,
    requestLog(name) as unknown as MiddlewareHandler<E>,
  );
  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        frameSrc: ["'none'"],
        baseUri: ["'none'"],
        objectSrc: ["'none'"],
      },
      // Keep invitation addresses and sign-in state out of same-origin referrers too.
      referrerPolicy: "strict-origin",
      xFrameOptions: "DENY",
      permissionsPolicy: { camera: false, microphone: false, geolocation: false },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.onError((error, c) => {
    const answer = (
      status: AppError["status"],
      code: string,
      message: string,
      fields?: Record<string, string>,
    ) => c.json({ error: { code, message, fields } }, status);
    if (error instanceof AppError) return answer(error.status, error.code, error.message, error.fields);
    if (error instanceof ZodError)
      return answer(422, "validation_error", "Check the highlighted fields", zodFieldErrors(error));
    if (error instanceof HTTPException)
      return error.status === 413
        ? answer(413, "payload_too_large", "The request is too large")
        : answer(400, "bad_request", "The request could not be read");
    logger.error(
      { err: error, requestId: c.get("requestId" as never), route: `${c.req.method} ${c.req.routePath}` },
      "unhandled error",
    );
    return answer(500, "internal_error", "Something went wrong. Try again.");
  });
  // Answers hold personal data, on redirects and errors too.
  app.use("/api/*", async (c, next) => {
    await next();
    c.header("cache-control", "private, no-store");
  });
  app.use("/api/*", bodyLimit({ maxSize: 256 * 1024 }));
  return app;
}

const notFoundRoute = { error: { code: "not_found", message: "Not found" } };

function memberApp() {
  const app = baseApp<MemberEnv>("member");
  const ownOrigin = sameOrigin(() => config().APP_URL) as unknown as MiddlewareHandler<MemberEnv>;
  const authHandler: MiddlewareHandler<MemberEnv> = async (c) => {
    // Replace any client-supplied value with the address the app trusts.
    const headers = new Headers(c.req.raw.headers);
    headers.set(CLIENT_IP_HEADER, clientIp(c) ?? "unknown");
    const init: RequestInit = { method: c.req.method, headers, signal: c.req.raw.signal };
    if (c.req.method !== "GET") init.body = await c.req.text();
    const response = await auth().handler(new Request(c.req.raw.url, init));
    // The library says "expired" or "too many attempts" only for addresses that
    // have an account. One answer for all does not tell which ones do.
    if (c.req.path === "/api/auth/sign-in/email-otp" && response.status >= 400 && response.status < 429)
      return c.json({ code: "INVALID_OTP", message: "This code is not valid" }, 400);
    return response;
  };
  // Apply the same origin check even before the browser has a session cookie.
  for (const [method, route] of AUTH_ROUTES) app.on(method, `/api/auth${route}`, ownOrigin, authHandler);

  const api = new Hono<MemberEnv>();
  api.use("*", ownOrigin, async (c, next) => {
    c.set("person", await resolvePerson(c.req.raw.headers));
    await next();
  });
  for (const module of MEMBER_MODULES) api.route("/", module);
  app.route("/api/v1", api);
  app.all("/api/*", (c) => c.json(notFoundRoute, 404));
  app.route("/", webApp(config().WEB_DIST_DIR ?? path.resolve(SERVER_ROOT, "../web/dist")));
  return app;
}

function adminApp() {
  const app = baseApp<AdminEnv>("admin");
  const ownOrigin = sameOrigin(() => config().ADMIN_URL) as unknown as MiddlewareHandler<AdminEnv>;
  app.get("/api/auth/start", startAdminSignIn);
  app.get("/api/auth/callback", finishAdminSignIn);
  app.post("/api/auth/sign-out", ownOrigin, signOutAdmin);

  const api = new Hono<AdminEnv>();
  // Every route needs an admin; superadmin routes check again with `requireAdmin(c, "superadmin")`.
  api.use("*", ownOrigin, async (c, next) => {
    const admin = await resolveAdmin(c);
    if (!admin) throw new AppError(401, "unauthorized", "Sign in to continue");
    c.set("admin", admin);
    await next();
  });
  for (const module of ADMIN_MODULES) api.route("/", module);
  app.route("/api/v1", api);
  app.all("/api/*", (c) => c.json(notFoundRoute, 404));
  app.route("/", webApp(config().ADMIN_DIST_DIR ?? path.resolve(SERVER_ROOT, "../admin/dist")));
  return app;
}

/**
 * Two apps in one server, told apart by the request's host. The admin API
 * exists only on the admin host, and the other way round.
 */
export function createApp() {
  const hosts = new Map<string, { fetch: (request: Request, env?: unknown) => Response | Promise<Response> }>(
    [
      [new URL(config().APP_URL).host, memberApp()],
      [new URL(config().ADMIN_URL).host, adminApp()],
    ],
  );
  const app = new Hono();
  app.route("/", health);
  app.all("*", (c) => {
    const target = hosts.get((c.req.header("host") ?? new URL(c.req.url).host).toLowerCase());
    if (!target) return c.text("Unknown host", 421);
    return target.fetch(c.req.raw, c.env);
  });
  return app;
}
