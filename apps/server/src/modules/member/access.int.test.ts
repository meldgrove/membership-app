import { beforeEach, expect, it } from "vitest";
import { MEMBER_MODULES } from "..";
import { adminCookie, createUser, member, resetDatabase } from "../../test/helpers";

beforeEach(resetDatabase);

it("keeps every member route except public configuration behind a member session", async () => {
  const admin = await createUser({ adminRole: "superadmin" });
  const session = await adminCookie(admin.id);
  for (const { method, path } of MEMBER_MODULES.flatMap((module) => module.routes)) {
    const route = `${method} ${path}`;
    const url = `/api/v1${path.replace(":id", admin.id).replace(":dimension", "people")}`;
    for (const cookie of [undefined, session]) {
      const { status, headers } = await member(method, url, { cookie });
      expect(status, route).toBe(route === "GET /config" ? 200 : 401);
      expect(headers.get("cache-control"), route).toBe("private, no-store");
    }
  }
});
