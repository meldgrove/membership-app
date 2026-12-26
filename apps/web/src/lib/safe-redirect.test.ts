import { expect, it } from "vitest";
import { safeRedirect } from "./safe-redirect";

it("keeps paths of this app with their query", () => {
  expect(safeRedirect("/check/1?step=people#top")).toBe("/check/1?step=people#top");
  expect(safeRedirect("/admin-sign-in?state=abc")).toBe("/admin-sign-in?state=abc");
});

it.each([
  undefined,
  "",
  "check",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "/team/..//other.example.org",
  "/%2e//other.example.org",
  "https://evil.example/",
  "javascript:alert(1)",
  "/sign-in?redirect=/sign-in",
])("goes home instead of to %j", (target) => {
  expect(safeRedirect(target)).toBe("/");
});
