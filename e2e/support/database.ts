import { createHash, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import type { Statement } from "@membership/shared/api/member";
import type { AdminRole, MemberRole } from "@membership/shared/roles";
import { DATABASE_URL } from "./env";

/*
 * What a test needs to exist before it starts, written straight into the
 * database. Every test gets an organization and people of its own.
 */
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 2, allowExitOnIdle: true });

export type TestPerson = { id: string; name: string; email: string };

const unique = () => randomUUID().slice(0, 8);
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export async function addPerson(person: {
  name: string;
  organizationId?: string;
  role?: MemberRole;
  adminRole?: AdminRole;
  /** False: invited, never signed in. */
  joined?: boolean;
}): Promise<TestPerson> {
  const email = `e2e-${unique()}@example.org`;
  const { rows } = await pool.query<{ id: string }>(
    `insert into users (name, email, organization_id, role, admin_role, joined_at)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [
      person.name,
      email,
      person.organizationId ?? null,
      person.role ?? "member",
      person.adminRole ?? null,
      person.joined === false ? null : new Date(),
    ],
  );
  return { id: rows[0]!.id, name: person.name, email };
}

export async function addOrganization(): Promise<{ id: string; name: string }> {
  const name = `Testverein ${unique()}`;
  const { rows } = await pool.query<{ id: string }>(
    "insert into organizations (name, seats, membership_start) values ($1, 10, current_date) returning id",
    [name],
  );
  return { id: rows[0]!.id, name };
}

/** An open round. With a value, every statement is answered with it, but nothing is sent. */
export async function addOpenRound(organizationId: string, value?: number): Promise<Statement[]> {
  const { rows: statements } = await pool.query<Statement>(
    "select id, dimension, text from statements where active order by dimension, position",
  );
  const { rows } = await pool.query<{ id: string }>(
    "insert into rounds (organization_id, number, statements, due_on) values ($1, 1, $2, $3) returning id",
    [organizationId, JSON.stringify(statements), daysFromNow(14)],
  );
  if (value !== undefined)
    await pool.query(
      "insert into answers (round_id, statement_id, value) select $1, unnest($2::uuid[]), $3",
      [rows[0]!.id, statements.map((statement) => statement.id), value],
    );
  return statements;
}

/** A passkey on a device that is gone, and one backup code. Returns the code. */
export async function addLostPasskey(person: TestPerson): Promise<string> {
  await pool.query(
    `insert into passkeys (name, user_id, credential_id, public_key, counter, device_type, backed_up)
     values ('Altes Handy', $1, $2, 'none', 0, 'singleDevice', false)`,
    [person.id, randomBytes(16).toString("base64url")],
  );
  const code = "abcdefghjkmnpqrs";
  await pool.query("insert into backup_codes (user_id, code_hash) values ($1, $2)", [
    person.id,
    createHash("sha256").update(code).digest("hex"),
  ]);
  return code.match(/.{4}/g)!.join("-");
}

/** A session of the admin app, for tests that are not about signing in. Returns the cookie's value. */
export async function addAdminSession(person: TestPerson): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await pool.query(
    "insert into admin_sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')",
    [createHash("sha256").update(token).digest("hex"), person.id],
  );
  return token;
}
