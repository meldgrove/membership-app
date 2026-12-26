import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { AdminRole, MemberRole } from "@membership/shared/roles";
import type { Locale } from "@membership/shared/dimensions";
import { organizations } from "./app";

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Everyone who can sign in: members of one organization, admins, or both.
 * An invitation creates the row; the first sign-in with a code from that
 * address accepts it. The authentication library uses this table and the
 * ones below, so property names follow its field names.
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Blank until the person has told us. */
    name: text("name").notNull().default(""),
    /** Always lowercase. */
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    locale: text("locale").$type<Locale>().notNull().default("de"),
    emailReminders: boolean("email_reminders").notNull().default(true),
    organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role").$type<MemberRole>().notNull().default("member"),
    adminRole: text("admin_role").$type<AdminRole>(),
    invitedAt: at("invited_at").notNull().defaultNow(),
    /** The first sign-in; null: still invited. */
    joinedAt: at("joined_at"),
    lastSignInAt: at("last_sign_in_at"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_users_organization").on(table.organizationId),
    check("users_role", sql`${table.role} in ('member', 'lead')`),
    check("users_admin_role", sql`${table.adminRole} in ('admin', 'superadmin')`),
    check("users_email_lowercase", sql`${table.email} = lower(${table.email})`),
  ],
);

/** Sessions of the membership app. */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    expiresAt: at("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "email" or "passkey": how this session began. */
    method: text("method").$type<"email" | "passkey">().notNull().default("email"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_sessions_user").on(table.userId)],
);

/** Used by the authentication library only; no passwords or providers here. */
export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: at("access_token_expires_at"),
  refreshTokenExpiresAt: at("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

/** Sign-in codes (hashed) and passkey challenges. */
export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_verifications_identifier").on(table.identifier)],
);

export const passkeys = pgTable(
  "passkeys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull().unique(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: at("created_at").defaultNow(),
    aaguid: text("aaguid"),
  },
  (table) => [index("idx_passkeys_user").on(table.userId)],
);

/**
 * What a session has proven for a change to the passkeys (auth/confirmation.ts):
 * the open question to a passkey, the open code by email, and the result.
 */
export const sessionChecks = pgTable(
  "session_checks",
  {
    sessionId: uuid("session_id")
      .primaryKey()
      .references(() => sessions.id, { onDelete: "cascade" }),
    challenge: text("challenge"),
    challengeExpiresAt: at("challenge_expires_at"),
    /** A keyed hash; six digits alone would be easy to guess from a plain one. */
    codeHash: text("code_hash"),
    codeAttempts: integer("code_attempts").notNull().default(0),
    codeExpiresAt: at("code_expires_at"),
    confirmedWith: text("confirmed_with").$type<"passkey" | "email" | "backup_code">(),
    /** Null again once a change has used the confirmation. */
    confirmedUntil: at("confirmed_until"),
  },
  (table) => [
    check(
      "session_checks_confirmed_with",
      sql`${table.confirmedWith} in ('passkey', 'email', 'backup_code')`,
    ),
  ],
);

/** An admin's way back without a passkey. A used code is deleted. */
export const backupCodes = pgTable(
  "backup_codes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256; the code itself is random and long enough. */
    codeHash: text("code_hash").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.codeHash] })],
);

export const authRateLimits = pgTable("auth_rate_limits", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** One-time codes that carry a sign-in from the membership app to the admin app. */
export const adminHandoffs = pgTable("admin_handoffs", {
  /** SHA-256 of the code. */
  codeHash: text("code_hash").primaryKey(),
  /** SHA-256 of the state the admin app keeps in a cookie. */
  stateHash: text("state_hash").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
});

/** Sessions of the admin app: separate from the membership app's. */
export const adminSessions = pgTable(
  "admin_sessions",
  {
    /** SHA-256 of the cookie's token. */
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_admin_sessions_user").on(table.userId)],
);

/** Days on which a member used the membership app: the only usage data the app keeps. */
export const activityDays = pgTable(
  "activity_days",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] }), index("idx_activity_day").on(table.day)],
);
