import { useState, type FormEvent } from "react";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MAX_PASSKEYS } from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { DialogFooter } from "@meldgrove/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { Spinner } from "@meldgrove/ui/spinner";
import { api } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { QueryView, Section } from "@/components/parts";
import { askPasskey } from "@/lib/ask-passkey";
import { authClient, AuthFailure, deviceName, isCancelled, passkeysSupported } from "@/lib/auth-client";
import { common } from "@/lib/common";
import { focusField } from "@/lib/focus-field";
import { unwrap, usePasskeys, useRefreshPasskeys, type Passkey } from "./api";
import { ConfirmedDialog } from "./confirmed-dialog";
import { messages } from "./messages";

function usePasskeyError() {
  const t = useT(messages);
  const message = useErrorMessage();
  return (error: unknown) => {
    if (!(error instanceof AuthFailure)) return message(error);
    const { cause } = error;
    if (cause.code === "TOO_MANY_PASSKEYS") return t("limit", { max: MAX_PASSKEYS });
    if (cause.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return t("known");
    return t(isCancelled(cause) ? "cancelled" : "failed");
  };
}

/** The name of a new passkey, or a new name for one. */
function NameDialog(props: { passkey: Passkey | null; suggestion: string; onClose: () => void }) {
  const { passkey, onClose } = props;
  const t = useT(messages);
  const tc = useT(common);
  const describe = usePasskeyError();
  const refresh = useRefreshPasskeys();
  const [name, setName] = useState(props.suggestion);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent, askAgain: (error: unknown) => boolean) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("passkeyNameMissing"));
      return focusField("passkey-name");
    }
    setPending(true);
    setError(null);
    try {
      await unwrap<unknown>(
        passkey
          ? authClient.passkey.updatePasskey({ id: passkey.id, name: name.trim() })
          : authClient.passkey.addPasskey({ name: name.trim() }),
      );
      await refresh();
      toast.success(t(passkey ? "passkeyRenamed" : "passkeyAdded"));
      onClose();
    } catch (cause) {
      if (!askAgain(cause)) setError(describe(cause));
      setPending(false);
    }
  };

  return (
    <ConfirmedDialog
      title={t(passkey ? "renameTitle" : "add")}
      description={passkey ? passkey.name || t("unnamed") : t("addText")}
      onClose={onClose}
    >
      {(askAgain) => (
        <form className="grid gap-6" noValidate onSubmit={(event) => void submit(event, askAgain)}>
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="passkey-name">{t("passkeyName")}</FieldLabel>
            <Input
              id="passkey-name"
              autoFocus
              value={name}
              maxLength={100}
              aria-invalid={Boolean(error)}
              aria-describedby="passkey-name-hint passkey-name-error"
              onChange={(event) => setName(event.target.value)}
            />
            <FieldDescription id="passkey-name-hint">{t("passkeyNameHint")}</FieldDescription>
            <FieldError id="passkey-name-error">{error}</FieldError>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Spinner /> : null}
              {t(passkey ? "rename" : "add")}
            </Button>
          </DialogFooter>
        </form>
      )}
    </ConfirmedDialog>
  );
}

function RemoveDialog({ passkey, onClose }: { passkey: Passkey; onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const describe = usePasskeyError();
  const refresh = useRefreshPasskeys();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const remove = async (askAgain: (error: unknown) => boolean) => {
    setPending(true);
    setError(null);
    try {
      await unwrap(authClient.passkey.deletePasskey({ id: passkey.id }));
      await refresh();
      toast.success(t("passkeyRemoved"));
      onClose();
    } catch (cause) {
      if (!askAgain(cause)) setError(describe(cause));
      setPending(false);
    }
  };

  return (
    <ConfirmedDialog
      title={t("removeTitle", { name: passkey.name || t("unnamed") })}
      description={t("removeText")}
      onClose={onClose}
    >
      {(askAgain) => (
        <div className="grid gap-4">
          <FieldError>{error}</FieldError>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {tc("cancel")}
            </Button>
            <Button variant="destructive" autoFocus disabled={pending} onClick={() => void remove(askAgain)}>
              {pending ? <Spinner /> : null}
              {t("remove")}
            </Button>
          </DialogFooter>
        </div>
      )}
    </ConfirmedDialog>
  );
}

/** Asks for this passkey and says whether it works. Changes nothing. */
function TestButton({ passkey, name }: { passkey: Passkey; name: string }) {
  const t = useT(messages);
  const message = useErrorMessage();
  const [pending, setPending] = useState(false);
  const test = async () => {
    setPending(true);
    try {
      await api.post(`/passkeys/${passkey.id}/test`, { answer: await askPasskey(passkey.id) });
      toast.success(t("testWorked", { name }));
    } catch (error) {
      toast.error(error instanceof AuthFailure ? t("testCancelled", { name }) : message(error));
    }
    setPending(false);
  };
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`${name}: ${t("test")}`}
      title={t("testTitle")}
      disabled={pending}
      onClick={() => void test()}
    >
      {pending ? <Spinner /> : null}
      {t("test")}
    </Button>
  );
}

export function PasskeysSection() {
  const t = useT(messages);
  const format = useFormatter();
  const passkeys = usePasskeys();
  const [naming, setNaming] = useState<Passkey | "new" | null>(null);
  const [removing, setRemoving] = useState<Passkey | null>(null);
  const nameOf = (passkey: Passkey) => passkey.name || t("unnamed");
  const list = passkeys.data ?? [];
  const full = list.length >= MAX_PASSKEYS;
  // A second passkey on the same kind of device, or a hardware key, needs a name of its own.
  const suggestion = list.some((passkey) => passkey.name === deviceName()) ? "" : deviceName();

  return (
    <Section title={t("passkeys")} description={t("passkeysText")}>
      <div className="grid gap-4">
        <QueryView query={passkeys}>
          {(list) =>
            list.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t("noPasskeys")}</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {list.map((passkey) => (
                  <li key={passkey.id} className="flex items-center gap-2 py-2 pr-2 pl-4">
                    <KeyRound className="text-muted-foreground mr-1 size-4 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium break-words">{nameOf(passkey)}</p>
                      <p className="text-muted-foreground text-xs">
                        {t("added", { date: format.date(new Date(passkey.createdAt).toISOString()) })}
                      </p>
                    </div>
                    {passkeysSupported() ? <TestButton passkey={passkey} name={nameOf(passkey)} /> : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${nameOf(passkey)}: ${t("rename")}`}
                      title={t("rename")}
                      onClick={() => setNaming(passkey)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${nameOf(passkey)}: ${t("remove")}`}
                      title={t("remove")}
                      onClick={() => setRemoving(passkey)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryView>
        {!passkeysSupported() ? (
          <p className="text-muted-foreground text-sm">{t("unsupported")}</p>
        ) : full ? (
          <p className="text-muted-foreground text-sm">{t("limit", { max: MAX_PASSKEYS })}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button variant="outline" disabled={!passkeys.data} onClick={() => setNaming("new")}>
              <Plus />
              {t("add")}
            </Button>
            {list.length > 0 ? (
              <p className="text-muted-foreground text-sm tabular-nums">
                {t("used", { used: list.length, max: MAX_PASSKEYS })}
              </p>
            ) : null}
          </div>
        )}
      </div>
      {naming ? (
        <NameDialog
          passkey={naming === "new" ? null : naming}
          suggestion={naming === "new" ? suggestion : (naming.name ?? "")}
          onClose={() => setNaming(null)}
        />
      ) : null}
      {removing ? <RemoveDialog passkey={removing} onClose={() => setRemoving(null)} /> : null}
    </Section>
  );
}
