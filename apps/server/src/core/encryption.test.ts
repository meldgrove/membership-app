import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it("reads a secret only with the AUTH_SECRET it was stored with", async () => {
  const { decrypt, encrypt } = await import("./encryption");
  const stored = encrypt("pässword");
  expect(stored).not.toBe(encrypt("pässword"));
  expect(decrypt(stored)).toBe("pässword");
  expect(decrypt("")).toBeNull();
  const damaged = Buffer.from(stored, "base64");
  damaged[damaged.length - 1]! ^= 1;
  expect(decrypt(damaged.toString("base64"))).toBeNull();

  vi.resetModules();
  vi.stubEnv("AUTH_SECRET", "another-secret-another-secret-another-secret");
  const later = await import("./encryption");
  expect(later.decrypt(stored)).toBeNull();
});
