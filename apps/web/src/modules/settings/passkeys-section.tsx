import { useState, type FormEvent } from "react";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@meldgrove/ui/button";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@meldgrove/ui/dialog";
import { Field, FieldError, FieldLabel } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { Spinner } from "@meldgrove/ui/spinner";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { QueryView, Section } from "@/components/parts";
import { authClient, deviceName, isCancelled, passkeysSupported } from "@/lib/auth-client";
import { common } from "@/lib/common";
import { focusField } from "@/lib/focus-field";
import { AuthFailure, unwrap, usePasskeys, useRefreshPasskeys, type Passkey } from "./api";
import { messages } from "./messages";

function usePasskeyError() {
  const t = useT(messages);
  return (error: unknown) => {
    const cause = error instanceof AuthFailure ? error.cause : null;
    if (cause?.code === "PASSKEY_REQUIRED") return t("passkeyRequired");
    if (cause?.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return t("known");
    return t(cause && isCancelled(cause) ? "cancelled" : "failed");
  };
}

/** The name of a new passkey, or a new name for one. */
function NameDialog({ passkey, onClose }: { passkey: Passkey | null; onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const describe = usePasskeyError();
  const refresh = useRefreshPasskeys();
  const [name, setName] = useState(passkey ? (passkey.name ?? "") : deviceName());
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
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
      setError(describe(cause));
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(passkey ? "renameTitle" : "add")}</DialogTitle>
          <DialogDescription className={passkey ? "sr-only" : undefined}>
            {t(passkey ? "passkeyName" : "addText")}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-6" noValidate onSubmit={(event) => void submit(event)}>
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="passkey-name">{t("passkeyName")}</FieldLabel>
            <Input
              id="passkey-name"
              value={name}
              maxLength={100}
              aria-invalid={Boolean(error)}
              aria-describedby="passkey-name-error"
              onChange={(event) => setName(event.target.value)}
            />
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
      </DialogContent>
    </Dialog>
  );
}

export function PasskeysSection() {
  const t = useT(messages);
  const format = useFormatter();
  const describe = usePasskeyError();
  const refresh = useRefreshPasskeys();
  const passkeys = usePasskeys();
  const [naming, setNaming] = useState<Passkey | "new" | null>(null);
  const [removing, setRemoving] = useState<Passkey | null>(null);
  const nameOf = (passkey: Passkey) => passkey.name || t("unnamed");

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
                  <li key={passkey.id} className="flex items-center gap-3 py-2 pr-2 pl-4">
                    <KeyRound className="text-muted-foreground size-4 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium break-words">{nameOf(passkey)}</p>
                      <p className="text-muted-foreground text-xs">
                        {t("added", { date: format.date(new Date(passkey.createdAt).toISOString()) })}
                      </p>
                    </div>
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
        {passkeysSupported() ? (
          <Button variant="outline" className="w-fit" onClick={() => setNaming("new")}>
            <Plus />
            {t("add")}
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm">{t("unsupported")}</p>
        )}
      </div>
      {naming ? (
        <NameDialog passkey={naming === "new" ? null : naming} onClose={() => setNaming(null)} />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("removeTitle", { name: removing ? nameOf(removing) : "" })}
        description={t("removeText")}
        confirmLabel={t("remove")}
        destructive
        onConfirm={async () => {
          try {
            await unwrap(authClient.passkey.deletePasskey({ id: removing!.id }));
            await refresh();
            toast.success(t("passkeyRemoved"));
          } catch (error) {
            toast.error(describe(error));
            throw error;
          }
        }}
      />
    </Section>
  );
}
