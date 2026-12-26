import { useCallback, useEffect, useRef, useState } from "react";
import { createRoute, Link, redirect } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { z } from "zod";
import { adminHandoffSchema, MAX_PASSKEYS, type AdminHandoff } from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { FieldError } from "@meldgrove/ui/field";
import { Spinner } from "@meldgrove/ui/spinner";
import { LoadingState } from "@meldgrove/ui/states";
import { api, ApiError } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useT } from "@membership/client/i18n";
import { meQuery, useConfig, useMe } from "@/app/me";
import { ConfirmWithCode } from "@/components/confirm-identity";
import { authClient, deviceName, isCancelled, passkeysSupported, type AuthError } from "@/lib/auth-client";
import { common } from "@/lib/common";
import { rootRoute } from "./root";
import { OutsidePage } from "./sign-in";

const messages = defineMessages({
  de: {
    title: "Zur Verwaltung",
    forwarding: "Du wirst weitergeleitet …",
    confirmText: "Bestätige mit deinem Passkey, dass du es bist.",
    confirm: "Mit Passkey bestätigen",
    createText:
      "Die Verwaltung ist mit einem Passkey geschützt: Du bestätigst mit Fingerabdruck, Gesicht oder der PIN deines Geräts. Lege jetzt einen an, danach geht es direkt weiter.",
    create: "Passkey anlegen und weiter",
    lost: "Passkey verloren? Backup-Code verwenden",
    codeTitle: "Bestätige, dass du es bist",
    recoverText:
      "Lege jetzt einen neuen Passkey an, danach geht es direkt weiter. Entferne den verlorenen später in den Einstellungen.",
    limit: "Du hast schon {max} Passkeys. Entferne zuerst einen in den Einstellungen der Twinebrook-App.",
    noAccessTitle: "Kein Zugang zur Verwaltung",
    noAccess:
      "Dein Konto {email} darf die Verwaltung nicht öffnen. Wenn du Zugang brauchst, bitte eine Person mit Superadmin-Rechten darum.",
    invalid: "Dieser Link ist unvollständig. Öffne die Verwaltung noch einmal.",
    openAdmin: "Verwaltung öffnen",
    unsupported: "Dieser Browser kann keine Passkeys. Öffne die Verwaltung in einem anderen Browser.",
    cancelled: "Abgebrochen. Versuche es noch einmal.",
    known: "Auf diesem Gerät gibt es schon einen Passkey für dieses Konto. Lade die Seite neu.",
    failed: "Das hat nicht geklappt. Versuche es noch einmal.",
  },
  en: {
    title: "Go to administration",
    forwarding: "Taking you there …",
    confirmText: "Confirm with your passkey that it is you.",
    confirm: "Confirm with passkey",
    createText:
      "The administration is protected by a passkey: you confirm with your fingerprint, face or device PIN. Create one now, then you go straight on.",
    create: "Create a passkey and continue",
    lost: "Lost your passkey? Use a backup code",
    codeTitle: "Confirm that it is you",
    recoverText:
      "Create a new passkey now, then you go straight on. Remove the lost one later in the settings.",
    limit: "You already have {max} passkeys. First remove one in the settings of the Twinebrook app.",
    noAccessTitle: "No access to administration",
    noAccess:
      "Your account {email} may not open the administration. If you need access, ask a person with superadmin rights.",
    invalid: "This link is incomplete. Open the administration again.",
    openAdmin: "Open administration",
    unsupported: "This browser does not support passkeys. Open the administration in another browser.",
    cancelled: "Cancelled. Try again.",
    known: "This device already has a passkey for this account. Reload the page.",
    failed: "That did not work. Try again.",
  },
});

/** Hands an admin over to the admin app, with a passkey sign-in of the last ten minutes. */
function AdminSignInPage() {
  const t = useT(messages);
  const tc = useT(common);
  const message = useErrorMessage();
  const client = useQueryClient();
  const me = useMe();
  const { adminUrl } = useConfig();
  const { state } = adminSignInRoute.useSearch();
  const valid = adminHandoffSchema.safeParse({ state }).success;
  const [phase, setPhase] = useState<"ask" | "working" | "leaving">(
    me.signedInWith === "passkey" ? "leaving" : "ask",
  );
  // Without a passkey at hand: prove it with codes, then create a new one.
  const [step, setStep] = useState<"passkey" | "code" | "create">(me.passkeys ? "passkey" : "create");
  const [error, setError] = useState<string | null>(null);

  const handOver = useCallback(async () => {
    setPhase("leaving");
    try {
      const { url } = await api.post<AdminHandoff>("/admin-handoff", { state });
      window.location.assign(url);
    } catch (cause) {
      // The passkey sign-in is too old: ask for the passkey again.
      if (!(cause instanceof ApiError && cause.code === "passkey_required")) setError(message(cause));
      setPhase("ask");
    }
  }, [state, message]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current || !valid || !me.adminRole || me.signedInWith !== "passkey") return;
    started.current = true;
    void handOver();
  }, [handOver, valid, me]);

  const proceed = async () => {
    setPhase("working");
    setError(null);
    const call =
      step === "passkey"
        ? authClient.signIn.passkey()
        : authClient.passkey.addPasskey({ name: deviceName() || undefined, createSession: true });
    const failure = await call.then(
      (result) => result.error as AuthError | null,
      () => ({ status: 0 }) as AuthError,
    );
    if (failure) {
      setPhase("ask");
      // Signed in too long ago to create the first passkey.
      if (failure.code === "CONFIRMATION_REQUIRED") setStep("code");
      else if (failure.code === "TOO_MANY_PASSKEYS") setError(t("limit", { max: MAX_PASSKEYS }));
      else if (failure.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") setError(t("known"));
      else setError(t(isCancelled(failure) ? "cancelled" : "failed"));
      return;
    }
    // Hand over once: the effect above would start it too when `me` changes, and a second
    // handover breaks off the first, which has already used up its state.
    started.current = true;
    // The passkey may belong to another account than before.
    await client.invalidateQueries({ queryKey: meQuery.queryKey });
    await handOver();
  };

  if (!me.adminRole)
    return (
      <OutsidePage title={t("noAccessTitle")} description={t("noAccess", { email: me.email })}>
        <Button asChild size="lg">
          <Link to="/">{tc("toStart")}</Link>
        </Button>
      </OutsidePage>
    );
  if (!valid)
    return (
      <OutsidePage title={t("title")} description={t("invalid")}>
        <Button asChild size="lg">
          <a href={adminUrl}>{t("openAdmin")}</a>
        </Button>
      </OutsidePage>
    );
  if (phase === "leaving")
    return (
      <OutsidePage title={t("title")}>
        <LoadingState label={t("forwarding")} />
      </OutsidePage>
    );
  if (step === "code")
    return (
      <OutsidePage title={t("codeTitle")}>
        <ConfirmWithCode
          onConfirmed={() => setStep("create")}
          onUsePasskey={me.passkeys ? () => setStep("passkey") : undefined}
        />
      </OutsidePage>
    );
  return (
    <OutsidePage
      title={t("title")}
      description={t(step === "passkey" ? "confirmText" : me.passkeys ? "recoverText" : "createText")}
    >
      {passkeysSupported() ? (
        <div className="grid gap-3">
          <Button size="lg" disabled={phase === "working"} onClick={() => void proceed()}>
            {phase === "working" ? <Spinner /> : <KeyRound />}
            {t(step === "passkey" ? "confirm" : "create")}
          </Button>
          <FieldError>{error}</FieldError>
          {step === "passkey" ? (
            <Button
              variant="link"
              className="h-auto justify-self-start px-0 text-left whitespace-normal"
              disabled={phase === "working"}
              onClick={() => {
                setError(null);
                setStep("code");
              }}
            >
              {t("lost")}
            </Button>
          ) : null}
        </div>
      ) : (
        <FieldError>{t("unsupported")}</FieldError>
      )}
      <Button asChild variant="link" className="text-muted-foreground mx-auto w-fit">
        <Link to="/">{tc("toStart")}</Link>
      </Button>
    </OutsidePage>
  );
}

export const adminSignInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin-sign-in",
  validateSearch: z.object({ state: z.string().optional().catch(undefined) }),
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.fetchQuery({ ...meQuery, staleTime: 0 });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401)
        throw redirect({ to: "/sign-in", search: { redirect: location.href } });
      throw error;
    }
  },
  component: AdminSignInPage,
});
