import { expect, it } from "vitest";
import { parseEmails } from "./emails";

it("reads lines, commas, semicolons and spaces", () => {
  expect(parseEmails("a@example.org\nb@example.org, c@example.org;d@example.org e@example.org\r\n")).toEqual({
    valid: ["a@example.org", "b@example.org", "c@example.org", "d@example.org", "e@example.org"],
    invalid: [],
  });
});

it("reads addresses copied from an email program", () => {
  expect(parseEmails('"Example, Robin" <robin@example.org>, Kim <kim@example.org>')).toEqual({
    valid: ["robin@example.org", "kim@example.org"],
    invalid: [],
  });
});

it("ignores case and repeats", () => {
  expect(parseEmails("A@Example.org a@example.org").valid).toEqual(["a@example.org"]);
});

it("names what is not an address", () => {
  expect(parseEmails("a@example.org, robin@, kim.example.org")).toEqual({
    valid: ["a@example.org"],
    invalid: ["robin@", "kim.example.org"],
  });
});

it("finds nothing in blank text", () => {
  expect(parseEmails(" \n , ")).toEqual({ valid: [], invalid: [] });
});
