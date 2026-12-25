import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { newOrganizationSchema } from "@membership/shared/api/admin";
import { ApiError } from "@membership/client/api";
import { useFormErrors } from "./form";

const valid = {
  name: "Beispielwerk e. V.",
  seats: 5,
  membershipStart: "2027-01-01",
  membershipEnd: null,
  notes: "",
  lead: { name: "", email: "Kim@Example.org ", locale: "de" as const },
};

describe("useFormErrors", () => {
  it("puts a message next to each wrong field", () => {
    const { result } = renderHook(() => useFormErrors());
    let input: unknown;
    act(() => {
      input = result.current.check(newOrganizationSchema, {
        ...valid,
        name: " ",
        seats: 0,
        membershipStart: "",
        lead: { ...valid.lead, email: "kim" },
      });
    });
    expect(input).toBeNull();
    expect(result.current.fields).toEqual({
      name: "Bitte ausfüllen.",
      seats: "Mindestens 1.",
      membershipStart: "Bitte ein Datum angeben.",
      "lead.email": "Das ist keine gültige E-Mail-Adresse.",
    });
  });

  it("returns the cleaned input", () => {
    const { result } = renderHook(() => useFormErrors());
    act(() => {
      expect(result.current.check(newOrganizationSchema, valid)).toMatchObject({
        notes: null,
        lead: { email: "kim@example.org" },
      });
    });
  });

  it("shows a server error at its field when it has one", () => {
    const { result } = renderHook(() => useFormErrors());
    const taken = new ApiError(409, "email_taken", "Taken");
    act(() => result.current.fail(taken, { email_taken: "lead.email" }));
    expect(result.current.fields).toEqual({
      "lead.email": "Mit dieser E-Mail-Adresse gibt es schon ein Konto.",
    });
    act(() => result.current.fail(new ApiError(500, "internal_error", "Oops")));
    expect(result.current.form).toBe("Etwas ist schiefgegangen. Versuche es noch einmal.");
  });
});
