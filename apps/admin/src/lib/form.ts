import { useCallback, useState } from "react";
import type { z } from "zod";
import { ApiError } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useT } from "@membership/client/i18n";

const messages = defineMessages({
  de: {
    missing: "Bitte ausfüllen.",
    email: "Das ist keine gültige E-Mail-Adresse.",
    date: "Bitte ein Datum angeben.",
    tooLong: "Zu lang: höchstens {count} Zeichen.",
    atLeast: "Mindestens {count}.",
    atMost: "Höchstens {count}.",
    whole: "Bitte eine ganze Zahl angeben.",
    invalid: "Bitte prüfen.",
  },
  en: {
    missing: "Please fill this in.",
    email: "This is not a valid email address.",
    date: "Please enter a date.",
    tooLong: "Too long: at most {count} characters.",
    atLeast: "At least {count}.",
    atMost: "At most {count}.",
    whole: "Please enter a whole number.",
    invalid: "Please check this.",
  },
});

export type FieldErrors = Record<string, string>;

/**
 * Messages next to a form's fields, by path ("lead.email"). `check` looks at
 * the input with the API's own schema before sending; `fail` takes an error
 * of the server. `form` is what belongs to no single field.
 */
export function useFormErrors() {
  const t = useT(messages);
  const errorMessage = useErrorMessage();
  const [fields, setFields] = useState<FieldErrors>({});
  const [form, setForm] = useState<string>();

  const describe = useCallback(
    (issue: z.core.$ZodIssue): string => {
      if (issue.code === "too_small")
        return issue.origin === "string" || issue.origin === "array"
          ? t("missing")
          : t("atLeast", { count: Number(issue.minimum) });
      if (issue.code === "too_big")
        return t(issue.origin === "string" ? "tooLong" : "atMost", { count: Number(issue.maximum) });
      if (issue.code === "invalid_format")
        return t(issue.format === "email" ? "email" : issue.format === "date" ? "date" : "invalid");
      if (issue.code === "invalid_type") return t(issue.expected === "int" ? "whole" : "missing");
      return t("invalid");
    },
    [t],
  );

  const check = useCallback(
    <T extends z.ZodType>(schema: T, value: z.input<T>): z.output<T> | null => {
      const result = schema.safeParse(value);
      const found: FieldErrors = {};
      for (const issue of result.error?.issues ?? []) found[issue.path.join(".")] ??= describe(issue);
      setFields(found);
      setForm(undefined);
      return result.success ? result.data : null;
    },
    [describe],
  );

  const fail = useCallback(
    (error: unknown, field: Record<string, string> = {}) => {
      if (error instanceof ApiError && field[error.code]) {
        setFields({ [field[error.code]!]: errorMessage(error) });
        setForm(undefined);
      } else if (error instanceof ApiError && error.fields) {
        setFields(Object.fromEntries(Object.keys(error.fields).map((key) => [key, t("invalid")])));
        setForm(errorMessage(error));
      } else setForm(errorMessage(error));
    },
    [errorMessage, t],
  );

  const reset = useCallback(() => {
    setFields({});
    setForm(undefined);
  }, []);

  return { fields, form, check, fail, reset };
}
export type FormErrors = ReturnType<typeof useFormErrors>;
