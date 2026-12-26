import { expect, it } from "vitest";
import { testDatabaseName } from "./global-setup";

it("allows a separate test database per checkout", () => {
  const url = new URL("postgres://localhost/membership_2_test");
  expect(testDatabaseName(url)).toBe("membership_2_test");
});

it.each(["membership", "postgres", "membership_test_backup", "bad-name_test", "x".repeat(59) + "_test"])(
  "refuses to reset %s",
  (name) => {
    expect(() => testDatabaseName(new URL(`postgres://localhost/${name}`))).toThrow("TEST_DATABASE_URL");
  },
);
