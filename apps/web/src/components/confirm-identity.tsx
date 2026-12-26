import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { needsBackupCode } from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { Spinner } from "@meldgrove/ui/spinner";
import { api, ApiError } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useT } from "@membership/client/i18n";
import { meQuery, useMe } from "@/app/me";
import { askPasskey } from "@/lib/ask-passkey";
import { AuthFailure, passkeysSupported } from "@/lib/auth-client";
import { focusField } from "@/lib/focus-field";

const messages = defineMessages({
  de: {
    passkeyText: "Bestätige zuerst mit einem deiner Passkeys, dass du es bist.",
    passkey: "Mit Passkey bestätigen",
    cancelled: "Abgebrochen, oder hier gibt es keinen deiner Passkeys. Versuche es noch einmal.",
    useEmail: "Kein Passkey zur Hand? Code per E-Mail verwenden",
    useBackup: "Passkey verloren? Backup-Code verwenden",
    usePasskey: "Doch mit Passkey bestätigen",
    emailText: "Bestätige zuerst, dass du es bist: mit einem Code, den wir an {email} schicken.",
    backupText:
      "Ohne Passkey brauchst du zwei Dinge: einen Code, den wir an {email} schicken, und einen deiner Backup-Codes.",
    noBackup:
      "Du hast keine Backup-Codes. Ohne Passkey kann dir nur helfen, wer diese App betreibt: Bitte darum, deine Passkeys zurückzusetzen.",
    sendCode: "Code senden",
    sent: "Der Code ist unterwegs an {email}. Schau auch im Spam-Ordner nach.",
    code: "Sechsstelliger Code",
    codeIncomplete: "Der Code hat sechs Ziffern.",
    backupCode: "Backup-Code",
    backupHint: "Jeder Backup-Code gilt einmal.",
    backupMissing: "Gib einen deiner Backup-Codes ein.",
    confirm: "Bestätigen",
    resend: "Neuen Code senden",
    resendIn: "Neuer Code in {seconds} s",
  },
  en: {
    passkeyText: "First confirm with one of your passkeys that it is you.",
    passkey: "Confirm with passkey",
    cancelled: "Cancelled, or none of your passkeys is here. Try again.",
    useEmail: "No passkey at hand? Use a code by email",
    useBackup: "Lost your passkey? Use a backup code",
    usePasskey: "Confirm with a passkey instead",
    emailText: "First confirm that it is you: with a code that we send to {email}.",
    backupText:
      "Without a passkey you need two things: a code that we send to {email}, and one of your backup codes.",
    noBackup:
      "You have no backup codes. Without a passkey, only the people who run this app can help: ask them to reset your passkeys.",
    sendCode: "Send code",
    sent: "The code is on its way to {email}. Check your spam folder too.",
    code: "Six-digit code",
    codeIncomplete: "The code has six digits.",
    backupCode: "Backup code",
    backupHint: "Each backup code works once.",
    backupMissing: "Enter one of your backup codes.",
    confirm: "Confirm",
    resend: "Send a new code",
    resendIn: "New code in {seconds} s",
  },
});

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

/**
 * Asks the person to prove that it is them, without leaving the page. The server
 * then allows one change to the passkeys or backup codes. A passkey comes first;
 * who has none at hand uses a code by email, admins together with a backup code.
 */
export function ConfirmIdentity({ onConfirmed }: { onConfirmed: () => void }) {
  const t = useT(messages);
  const me = useMe();
  const message = useErrorMessage();
  const canUsePasskey = me.passkeys > 0 && passkeysSupported();
  const [withCode, setWithCode] = useState(!canUsePasskey);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (withCode)
    return (
      <ConfirmWithCode
        onConfirmed={onConfirmed}
        onUsePasskey={canUsePasskey ? () => setWithCode(false) : undefined}
      />
    );

  const confirm = async () => {
    setPending(true);
    setError(null);
    try {
      await api.post("/confirmation", { answer: await askPasskey() });
      onConfirmed();
    } catch (cause) {
      setError(cause instanceof AuthFailure ? t("cancelled") : message(cause));
      setPending(false);
    }
  };
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">{t("passkeyText")}</p>
      <Button autoFocus disabled={pending} onClick={() => void confirm()}>
        {pending ? <Spinner /> : <KeyRound />}
        {t("passkey")}
      </Button>
      <FieldError>{error}</FieldError>
      <Button
        variant="link"
        className="h-auto justify-self-start px-0 text-left whitespace-normal"
        disabled={pending}
        onClick={() => setWithCode(true)}
      >
        {t(needsBackupCode(me) ? "useBackup" : "useEmail")}
      </Button>
    </div>
  );
}

/** The way without a passkey: a code by email, and for admins who have a passkey a backup code. */
export function ConfirmWithCode(props: { onConfirmed: () => void; onUsePasskey?: () => void }) {
  const t = useT(messages);
  const me = useMe();
  const client = useQueryClient();
  const message = useErrorMessage();
  const strict = needsBackupCode(me);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [pending, setPending] = useState<"send" | "confirm" | null>(null);
  const [error, setError] = useState<{ field: "code" | "backup"; text: string } | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const fail = (field: "code" | "backup", text: string) => {
    setError({ field, text });
    focusField(field === "code" ? "confirm-code" : "confirm-backup-code");
  };

  const send = async () => {
    setPending("send");
    setError(null);
    try {
      await api.post("/confirmation/code");
      setSent(true);
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (cause) {
      fail("code", message(cause));
    }
    setPending(null);
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length < CODE_LENGTH) return fail("code", t("codeIncomplete"));
    if (strict && !backupCode.trim()) return fail("backup", t("backupMissing"));
    setPending("confirm");
    setError(null);
    try {
      await api.post("/confirmation", { code, backupCode: strict ? backupCode : undefined });
      // One backup code fewer.
      if (strict) void client.invalidateQueries({ queryKey: meQuery.queryKey });
      props.onConfirmed();
    } catch (cause) {
      const backup = cause instanceof ApiError && cause.code === "backup_code_wrong";
      fail(backup ? "backup" : "code", message(cause));
      setPending(null);
    }
  };

  const toPasskey = props.onUsePasskey ? (
    <Button
      type="button"
      variant="link"
      className="h-auto justify-self-start px-0"
      onClick={props.onUsePasskey}
    >
      {t("usePasskey")}
    </Button>
  ) : null;

  if (strict && me.backupCodes === 0 && !sent)
    return (
      <div className="grid gap-4">
        <p className="text-sm">{t("noBackup")}</p>
        {toPasskey}
      </div>
    );
  if (!sent)
    return (
      <div className="grid gap-4">
        <p className="text-muted-foreground text-sm break-words">
          {t(strict ? "backupText" : "emailText", { email: me.email })}
        </p>
        <Button autoFocus disabled={pending !== null} onClick={() => void send()}>
          {pending ? <Spinner /> : null}
          {t("sendCode")}
        </Button>
        <FieldError>{error?.text}</FieldError>
        {toPasskey}
      </div>
    );
  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void confirm(event)}>
      <p role="status" className="text-muted-foreground text-sm break-words">
        {t("sent", { email: me.email })}
      </p>
      <Field data-invalid={error?.field === "code"}>
        <FieldLabel htmlFor="confirm-code">{t("code")}</FieldLabel>
        <Input
          id="confirm-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          aria-invalid={error?.field === "code"}
          aria-describedby="confirm-code-error"
          className="font-mono tracking-widest"
          // Pasted codes may hold spaces.
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
        />
        <FieldError id="confirm-code-error">{error?.field === "code" ? error.text : null}</FieldError>
      </Field>
      {strict ? (
        <Field data-invalid={error?.field === "backup"}>
          <FieldLabel htmlFor="confirm-backup-code">{t("backupCode")}</FieldLabel>
          <Input
            id="confirm-backup-code"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={100}
            placeholder="xxxx-xxxx-xxxx-xxxx"
            value={backupCode}
            aria-invalid={error?.field === "backup"}
            aria-describedby="confirm-backup-code-hint confirm-backup-code-error"
            className="font-mono"
            onChange={(event) => setBackupCode(event.target.value)}
          />
          <FieldDescription id="confirm-backup-code-hint">{t("backupHint")}</FieldDescription>
          <FieldError id="confirm-backup-code-error">
            {error?.field === "backup" ? error.text : null}
          </FieldError>
        </Field>
      ) : null}
      <Button type="submit" disabled={pending !== null}>
        {pending === "confirm" ? <Spinner /> : null}
        {t("confirm")}
      </Button>
      <div className="grid gap-2">
        <Button
          type="button"
          variant="link"
          className="h-auto justify-self-start px-0 tabular-nums"
          disabled={wait > 0 || pending !== null}
          onClick={() => void send()}
        >
          {wait > 0 ? t("resendIn", { seconds: wait }) : t("resend")}
        </Button>
        {toPasskey}
      </div>
    </form>
  );
}
