import { useState } from "react";
import { toast } from "sonner";
import { Field, FieldDescription, FieldError, FieldLabel } from "@meldgrove/ui/field";
import { Textarea } from "@meldgrove/ui/textarea";
import { ApiError } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { useT } from "@membership/client/i18n";
import { focusField } from "@/lib/focus-field";
import { FormDialog } from "@/components/form-dialog";
import { useInvite } from "./api";
import { parseEmails } from "./emails";
import { messages } from "./messages";

const MAX_AT_ONCE = 50;

export function InviteDialog({ free, onClose }: { free: number; onClose: () => void }) {
  const t = useT(messages);
  const message = useErrorMessage();
  const invite = useInvite();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { valid, invalid } = parseEmails(text);

  const problem = () => {
    if (invalid.length > 0) return t("emailsInvalid", { list: invalid.join(", ") });
    if (valid.length === 0) return t("emailsMissing");
    if (valid.length > MAX_AT_ONCE) return t("emailsMany");
    if (valid.length > free) return t("noSeats", { count: free, free });
    return null;
  };

  const submit = () => {
    const found = problem();
    setError(found);
    if (found) return focusField("emails");
    invite.mutate(valid, {
      onSuccess: () => {
        toast.success(t("sent", { count: valid.length }));
        onClose();
      },
      onError: (cause) => {
        const taken = cause instanceof ApiError && cause.code === "email_taken" ? cause.fields?.emails : null;
        setError(taken ? t("taken", { list: taken }) : message(cause));
      },
    });
  };

  return (
    <FormDialog
      title={t("invite")}
      description={t("inviteText")}
      submitLabel={valid.length > 0 ? t("send", { count: valid.length }) : t("sendNone")}
      pending={invite.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor="emails">{t("emails")}</FieldLabel>
        <Textarea
          id="emails"
          rows={6}
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={"kim@example.org\nrobin@example.org"}
          className="max-h-64 min-h-32"
          value={text}
          aria-invalid={Boolean(error)}
          aria-describedby="emails-hint emails-error"
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
        <FieldDescription id="emails-hint">{t("emailsHint")}</FieldDescription>
        <FieldError id="emails-error" className="break-words">
          {error}
        </FieldError>
      </Field>
    </FormDialog>
  );
}
