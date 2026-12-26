import { createHash, createHmac, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { vi } from "vitest";
import type { AdminRole, MemberRole } from "@membership/shared/roles";
import { forgetActivity } from "../auth/member";
import { addDays, today } from "../core/dates";
import { getDb, type Tx } from "../db/client";
import { adminSessions, organizations, sessions, statements, users } from "../db/schema";
import { DIMENSIONS } from "@membership/shared/dimensions";
import { createApp } from "../http/app";

/** Empties every table. */
export async function resetDatabase() {
  const { rows } = await getDb().execute<{ name: string }>(
    sql`select quote_ident(tablename) as name from pg_tables where schemaname = 'public'`,
  );
  await getDb().execute(
    sql.raw(`truncate table ${rows.map((row) => row.name).join(", ")} restart identity cascade`),
  );
  forgetActivity();
}

/** Let a concurrent request reach the lock held by this transaction. */
export async function waitForLockWaiter(tx: Tx) {
  await vi.waitFor(async () => {
    const { rows } = await tx.execute(sql`
      select 1 from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`);
    if (!rows.length) throw new Error("No other transaction is waiting for this lock yet");
  });
}

export async function createOrganization(values: Partial<typeof organizations.$inferInsert> = {}) {
  const [row] = await getDb()
    .insert(organizations)
    .values({ name: "Example", seats: 10, membershipStart: addDays(today(), -30), ...values })
    .returning();
  return row!;
}

/** Two statements per dimension. */
export async function createStatements() {
  return getDb()
    .insert(statements)
    .values(
      DIMENSIONS.flatMap((dimension) =>
        [1, 2].map((position) => ({
          dimension,
          position,
          text: { de: `${dimension} ${position} de`, en: `${dimension} ${position} en` },
        })),
      ),
    )
    .returning();
}

export async function createUser(
  values: Partial<typeof users.$inferInsert> & { role?: MemberRole; adminRole?: AdminRole | null } = {},
) {
  const [row] = await getDb()
    .insert(users)
    .values({
      email: `${randomBytes(5).toString("hex")}@example.org`,
      name: "Test Person",
      emailVerified: true,
      joinedAt: new Date(),
      ...values,
    })
    .returning();
  return row!;
}

/** A real session cookie of the membership app. */
export async function memberCookie(
  userId: string,
  options: { method?: "email" | "passkey"; createdAt?: Date } = {},
) {
  const token = randomBytes(24).toString("hex");
  await getDb()
    .insert(sessions)
    .values({ token, userId, expiresAt: new Date(Date.now() + 86_400_000), ...options });
  const signature = createHmac("sha256", process.env.AUTH_SECRET!).update(token).digest("base64");
  return `membership.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

/** A real session cookie of the admin app. */
export async function adminCookie(userId: string) {
  const token = randomBytes(24).toString("hex");
  await getDb()
    .insert(adminSessions)
    .values({
      tokenHash: createHash("sha256").update(token).digest("hex"),
      userId,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
  return `membership_admin_session=${token}`;
}

let app: ReturnType<typeof createApp> | undefined;

type Options = { cookie?: string; body?: unknown; headers?: Record<string, string> };

async function call(base: string, method: string, path: string, options: Options) {
  app ??= createApp();
  const headers: Record<string, string> = {
    host: new URL(base).host,
    origin: base,
    accept: "application/json",
    ...(options.cookie ? { cookie: options.cookie } : {}),
    ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    ...options.headers,
  };
  const response = await app.request(`${base}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  const json = response.headers.get("content-type")?.includes("json");
  return {
    status: response.status,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read answers loosely
    body: (json ? JSON.parse(bytes.toString()) : bytes) as any,
    headers: response.headers,
  };
}

/** A request to the membership app, e.g. member("GET", "/api/v1/me", { cookie }). */
export const member = (method: string, path: string, options: Options = {}) =>
  call(process.env.APP_URL!, method, path, options);
/** A request to the admin app. */
export const admin = (method: string, path: string, options: Options = {}) =>
  call(process.env.ADMIN_URL!, method, path, options);
