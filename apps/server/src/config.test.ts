import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("requires separate hostnames even on different ports", async () => {
  vi.stubEnv("APP_URL", "https://community.example.org");
  vi.stubEnv("ADMIN_URL", "https://COMMUNITY.example.org:8443");
  const { config } = await import("./config");
  expect(config).toThrow(/ADMIN_URL.*different hostname/);
});

it("accepts different hostnames on the same port", async () => {
  vi.stubEnv("APP_URL", "https://community.example.org");
  vi.stubEnv("ADMIN_URL", "https://admin.community.example.org");
  const { config } = await import("./config");
  expect(config().ADMIN_URL).toBe("https://admin.community.example.org");
});
