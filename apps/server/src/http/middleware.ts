import { randomUUID } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import type { z } from "zod";
import { hasAdminRole, type AdminRole } from "@membership/shared/roles";
import type { Admin } from "../auth/admin";
import type { Person } from "../auth/member";
import { logger } from "../logger";
import type { AdminEnv, AnyEnv, MemberEnv } from "./env";
import { AppError, forbidden, notFound, parseWith, unauthorized } from "./errors";
import { parseJsonBody, storableText } from "./json";

export const requestId: MiddlewareHandler<AnyEnv> = async (c, next) => {
  const id = randomUUID();
  c.set("requestId", id);
  c.header("x-request-id", id);
  await next();
};

export const requestLog =
  (app: "member" | "admin"): MiddlewareHandler<AnyEnv> =>
  async (c, next) => {
    const started = performance.now();
    await next();
    if (c.req.path.startsWith("/assets/")) return;
    logger.info(
      {
        app,
        requestId: c.get("requestId"),
        method: c.req.method,
        route: c.req.routePath,
        status: c.res.status,
        ms: Math.round(performance.now() - started),
      },
      "request",
    );
  };

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Cross-site request protection: changes need the origin of this very app. */
export const sameOrigin =
  (allowed: () => string): MiddlewareHandler<AnyEnv> =>
  async (c, next) => {
    if (!SAFE_METHODS.has(c.req.method) && c.req.header("origin") !== allowed())
      throw new AppError(403, "forbidden", "Cross-site request rejected");
    await next();
  };

export type Member = Person & { organization: NonNullable<Person["organization"]> };

export function requirePerson(c: Context<MemberEnv>): Person {
  const person = c.get("person");
  if (!person) throw unauthorized();
  return person;
}

/** Someone with an organization. For reading; changes need `requireActiveMember`. */
export function requireMember(c: Context<MemberEnv>): Member {
  const person = requirePerson(c);
  if (!person.organization) throw new AppError(403, "no_organization", "This account has no organization");
  return person as Member;
}

/** For every change: the membership must be active. */
export function requireActiveMember(c: Context<MemberEnv>): Member {
  const member = requireMember(c);
  if (member.organization.state !== "active")
    throw new AppError(403, "membership_inactive", "The membership is not active. You can only read.");
  return member;
}

export function requireLead(c: Context<MemberEnv>): Member {
  const member = requireActiveMember(c);
  if (member.organization.role !== "lead") throw forbidden("Only leads can do this");
  return member;
}

export function requireAdmin(c: Context<AdminEnv>, minimum: AdminRole = "admin"): Admin {
  const admin = c.get("admin");
  if (!admin) throw unauthorized();
  if (!hasAdminRole(admin.role, minimum)) throw forbidden("Only superadmins can do this");
  return admin;
}

/** The JSON body validated with a shared schema. */
export async function jsonBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  return parseJsonBody(await c.req.text(), schema);
}

export function queryOf<T extends z.ZodType>(c: Context, schema: T): z.infer<T> {
  const query = c.req.query();
  Object.values(query).forEach(storableText);
  return parseWith(schema, query);
}

/** A route parameter that must be a UUID (404 otherwise, like an unknown id). */
export function idParam(c: Context, name = "id"): string {
  const value = c.req.param(name) ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw notFound();
  return value.toLowerCase();
}
