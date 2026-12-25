import { sql } from "drizzle-orm";
import { emailSchema } from "@membership/shared/api/common";
import { audit } from "../core/audit";
import { getDb } from "../db/client";
import { users } from "../db/schema";
import { config } from "../config";

export async function createSuperadmin([address, ...name]: string[]) {
  const email = emailSchema.safeParse(address);
  if (!email.success) throw new Error("Give an email address: cli create-superadmin <email> [name]");
  await getDb().transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ email: email.data, name: name.join(" "), adminRole: "superadmin" })
      .onConflictDoUpdate({ target: users.email, set: { adminRole: "superadmin", updatedAt: sql`now()` } })
      .returning();
    await audit(tx, { category: "system", action: "admin.added", subject: user!.name || user!.email });
  });
  process.stdout.write(`${email.data} is a superadmin. Sign in at ${config().ADMIN_URL}\n`);
}
