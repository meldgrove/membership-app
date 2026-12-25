import { expect, it } from "vitest";
import { safeRedirect } from "./safe-redirect";

const origin = "https://community.example.org";

it("keeps paths of this app with their query", () => {
  expect(safeRedirect("/check/1?step=people#top", origin)).toBe("/check/1?step=people#top");
  expect(safeRedirect("/admin-sign-in?state=abc", origin)).toBe("/admin-sign-in?state=abc");
});

it.each([
  undefined,
  "",
  "check",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "https://evil.example/",
  "javascript:alert(1)",
  "/sign-in?redirect=/sign-in",
])("goes home instead of to %j", (target) => {
  expect(safeRedirect(target, origin)).toBe("/");
});
