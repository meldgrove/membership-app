import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createRoute, redirect, useRouter } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { z } from "zod";
import { Button } from "@meldgrove/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { SignInPage as SignInLayout } from "@meldgrove/ui/sign-in-page";
import { Spinner } from "@meldgrove/ui/spinner";
import { AppTile } from "@membership/client/app-tile";
import { defineMessages, useT } from "@membership/client/i18n";
import { GuestLocaleButton } from "@/app/locale";
import { meQuery, useConfig } from "@/app/me";
import { useDocumentTitle } from "@/app/page";
import { authClient, isCancelled, passkeysSupported, type AuthError } from "@/lib/auth-client";
import { REPOSITORY_URL } from "@/lib/repository";
import { focusField } from "@/lib/focus-field";
import { safeRedirect } from "@/lib/safe-redirect";
import { rootRoute } from "./root";

const messages = defineMessages({
  de: {
    tagline: "Seht, wo eure Organisation mit KI steht, und geht gemeinsam den nächsten Schritt.",
    signIn: "Anmelden",
    signInText: "Du brauchst kein Passwort: Wir schicken dir einen Code.",
    email: "E-Mail-Adresse",
    emailInvalid: "Gib eine gültige E-Mail-Adresse ein, zum Beispiel name@example.org.",
    sendCode: "Code senden",
    or: "oder",
    passkey: "Mit Passkey anmelden",
    enterCode: "Code eingeben",
    codeSent: "Wenn es ein Konto mit dieser Adresse gibt, ist der Code unterwegs: {email}",
    code: "Sechsstelliger Code",
    codeIncomplete: "Der Code hat sechs Ziffern.",
    codeWrong: "Dieser Code stimmt nicht. Prüfe die Ziffern, oder lass dir einen neuen schicken.",
    codeExpired: "Dieser Code ist abgelaufen. Lass dir einen neuen schicken.",
    codeAttempts: "Zu viele Versuche mit diesem Code. Lass dir einen neuen schicken.",
    submitCode: "Anmelden",
    resend: "Neuen Code senden",
    resendIn: "Neuer Code in {seconds} s",
    resent: "Wir haben einen neuen Code angefordert. Der alte gilt nicht mehr.",
    otherAddress: "Andere Adresse verwenden",
    spam: "Nichts angekommen? Schau auch im Spam-Ordner nach.",
    cancelled: "Die Anmeldung mit Passkey wurde abgebrochen. Versuche es noch einmal, oder nimm einen Code.",
    passkeyUnknown: "Dieser Passkey gehört zu keinem Konto. Melde dich mit einem Code an.",
    tooMany: "Zu viele Versuche. Warte eine Minute.",
    offline: "Keine Verbindung. Prüfe dein Internet und versuche es noch einmal.",
    failed: "Das hat nicht geklappt. Versuche es noch einmal.",
  },
  en: {
    tagline: "See where your organization stands with AI, and take the next step together.",
    signIn: "Sign in",
    signInText: "You do not need a password: we send you a code.",
    email: "Email address",
    emailInvalid: "Enter a valid email address, for example name@example.org.",
    sendCode: "Send code",
    or: "or",
    passkey: "Sign in with a passkey",
    enterCode: "Enter the code",
    codeSent: "If there is an account with this address, the code is on its way: {email}",
    code: "Six-digit code",
    codeIncomplete: "The code has six digits.",
    codeWrong: "This code is not right. Check the digits, or ask for a new one.",
    codeExpired: "This code has expired. Ask for a new one.",
    codeAttempts: "Too many attempts with this code. Ask for a new one.",
    submitCode: "Sign in",
    resend: "Send a new code",
    resendIn: "New code in {seconds} s",
    resent: "We have asked for a new code. The old one no longer works.",
    otherAddress: "Use another address",
    spam: "Nothing there? Check your spam folder too.",
    cancelled: "Signing in with a passkey was cancelled. Try again, or use a code.",
    passkeyUnknown: "This passkey belongs to no account. Sign in with a code.",
    tooMany: "Too many attempts. Wait a minute.",
    offline: "No connection. Check your internet and try again.",
    failed: "That did not work. Try again.",
  },
});
type MessageKey = keyof (typeof messages)["de"];

const CODE_LENGTH = 6;
const ATTEMPTS_PER_CODE = 3;
const RESEND_SECONDS = 30;

function generalError(error: AuthError): MessageKey {
  if (error.status === 429) return "tooMany";
  return error.status === 0 ? "offline" : "failed";
}

/** Runs a call of the auth client; a network failure becomes an error like any other. */
async function attempt<T>(call: Promise<{ data: T | null; error: AuthError | null }>) {
  try {
    return await call;
  } catch {
    return { data: null, error: { status: 0 } as AuthError };
  }
}

export const requestCode = (email: string) =>
  attempt(authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" }));

/** The frame of the pages before and around the app. */
export function OutsidePage(props: { title: string; description?: string; children: ReactNode }) {
  const t = useT(messages);
  const { appName } = useConfig();
  useDocumentTitle(props.title);
  return (
    <SignInLayout
      app={{ name: appName, icon: <AppTile data-app-tile="" /> }}
      tagline={t("tagline")}
      title={props.title}
      description={props.description}
      repositoryUrl={REPOSITORY_URL}
    >
      {props.children}
    </SignInLayout>
  );
}

function SignInPage() {
  const search = signInRoute.useSearch();
  const router = useRouter();
  const client = useQueryClient();
  const [email, setEmail] = useState(search.email ?? "");
  const [codeSent, setCodeSent] = useState(false);

  const finish = () => {
    // Nothing of an earlier session may show up for this person.
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== "config" });
    router.history.push(safeRedirect(search.redirect));
  };

  return codeSent ? (
    <CodeStep email={email} onDone={finish} onBack={() => setCodeSent(false)} />
  ) : (
    <EmailStep email={email} onEmail={setEmail} onSent={() => setCodeSent(true)} onDone={finish} />
  );
}

function EmailStep(props: {
  email: string;
  onEmail: (email: string) => void;
  onSent: () => void;
  onDone: () => void;
}) {
  const t = useT(messages);
  const { onDone } = props;
  const [pending, setPending] = useState<"code" | "passkey" | null>(null);
  const [emailError, setEmailError] = useState<MessageKey | null>(null);
  const [passkeyError, setPasskeyError] = useState<MessageKey | null>(null);
  const autofillStarted = useRef(false);

  // Browsers that can offer a passkey in the suggestions of the email field.
  useEffect(() => {
    if (autofillStarted.current || !passkeysSupported()) return;
    autofillStarted.current = true;
    void (async () => {
      if (!(await PublicKeyCredential.isConditionalMediationAvailable?.())) return;
      const { data, error } = await attempt(authClient.signIn.passkey({ autoFill: true }));
      if (data) onDone();
      else if (error && !isCancelled(error) && error.status === 401) setPasskeyError("passkeyUnknown");
    })();
  }, [onDone]);

  const sendCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!z.email().safeParse(props.email.trim()).success) {
      setEmailError("emailInvalid");
      focusField("email");
      return;
    }
    setPending("code");
    setEmailError(null);
    const { error } = await requestCode(props.email.trim());
    setPending(null);
    if (error) setEmailError(generalError(error));
    else props.onSent();
  };

  const signInWithPasskey = async () => {
    setPending("passkey");
    setPasskeyError(null);
    const { data, error } = await attempt(authClient.signIn.passkey());
    if (data) return onDone();
    setPending(null);
    if (!error) return;
    if (isCancelled(error)) setPasskeyError("cancelled");
    else setPasskeyError(error.status === 401 ? "passkeyUnknown" : generalError(error));
  };

  return (
    <OutsidePage title={t("signIn")} description={t("signInText")}>
      <form onSubmit={(event) => void sendCode(event)} noValidate>
        <FieldGroup className="gap-5">
          <Field data-invalid={Boolean(emailError)}>
            <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="username webauthn"
              autoFocus
              value={props.email}
              aria-invalid={Boolean(emailError)}
              aria-describedby="email-error"
              onChange={(event) => props.onEmail(event.target.value)}
            />
            <FieldError id="email-error">{emailError ? t(emailError) : null}</FieldError>
          </Field>
          <Button type="submit" size="lg" disabled={pending !== null}>
            {pending === "code" ? <Spinner /> : null}
            {t("sendCode")}
          </Button>
          {passkeysSupported() ? (
            <>
              <FieldSeparator>{t("or")}</FieldSeparator>
              <Field>
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  disabled={pending !== null}
                  aria-describedby="passkey-error"
                  onClick={() => void signInWithPasskey()}
                >
                  {pending === "passkey" ? <Spinner /> : <KeyRound />}
                  {t("passkey")}
                </Button>
                <FieldError id="passkey-error">{passkeyError ? t(passkeyError) : null}</FieldError>
              </Field>
            </>
          ) : null}
        </FieldGroup>
      </form>
      <GuestLocaleButton />
    </OutsidePage>
  );
}

function CodeStep(props: { email: string; onDone: () => void; onBack: () => void }) {
  const t = useT(messages);
  const email = props.email.trim();
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<"code" | "resend" | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [resent, setResent] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const wrongCodes = useRef(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  // The field is disabled while the code is checked. Give it back for the next try.
  useEffect(() => {
    if (pending === null) focusField("code");
  }, [pending]);

  const submit = async (otp: string) => {
    if (otp.length < CODE_LENGTH) return setError("codeIncomplete");
    setPending("code");
    setError(null);
    setResent(false);
    const result = await attempt(authClient.signIn.emailOtp({ email, otp }));
    if (!result.error) return props.onDone();
    setPending(null);
    setCode("");
    if (result.error.status === 0 || result.error.status === 429) return setError(generalError(result.error));
    if (result.error.code === "OTP_EXPIRED") return setError("codeExpired");
    // The server ends a code after three tries. Counted here too, so that the
    // answer is the same whether or not there is an account.
    wrongCodes.current += 1;
    const used = result.error.code === "TOO_MANY_ATTEMPTS" || wrongCodes.current >= ATTEMPTS_PER_CODE;
    setError(used ? "codeAttempts" : "codeWrong");
  };

  const resend = async () => {
    setPending("resend");
    setError(null);
    const result = await requestCode(email);
    setPending(null);
    if (result.error) return setError(generalError(result.error));
    wrongCodes.current = 0;
    setCode("");
    setResent(true);
    setWait(RESEND_SECONDS);
  };

  return (
    <OutsidePage title={t("enterCode")} description={t("codeSent", { email })}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit(code);
        }}
      >
        <FieldGroup className="gap-5">
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="code">{t("code")}</FieldLabel>
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              disabled={pending === "code"}
              aria-invalid={Boolean(error)}
              aria-describedby="code-error"
              className="h-12 text-center font-mono text-2xl tracking-[0.4em] md:text-2xl"
              onChange={(event) => {
                // Pasted codes may hold spaces.
                const digits = event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
                setCode(digits);
                if (digits.length === CODE_LENGTH && digits !== code) void submit(digits);
              }}
            />
            <FieldError id="code-error">{error ? t(error) : null}</FieldError>
          </Field>
          <Button type="submit" size="lg" disabled={pending !== null}>
            {pending === "code" ? <Spinner /> : null}
            {t("submitCode")}
          </Button>
        </FieldGroup>
      </form>
      <div className="flex flex-col items-start gap-1 border-t pt-4 text-sm">
        <p className="text-muted-foreground mb-2">{t("spam")}</p>
        <Button
          type="button"
          variant="link"
          className="h-8 px-0 tabular-nums"
          disabled={wait > 0 || pending !== null}
          onClick={() => void resend()}
        >
          {wait > 0 ? t("resendIn", { seconds: wait }) : t("resend")}
        </Button>
        <Button type="button" variant="link" className="h-8 px-0" onClick={props.onBack}>
          {t("otherAddress")}
        </Button>
        <p role="status" className="text-muted-foreground">
          {resent ? t("resent") : null}
        </p>
      </div>
    </OutsidePage>
  );
}

export const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in",
  validateSearch: z.object({
    email: z.string().optional().catch(undefined),
    redirect: z.string().optional().catch(undefined),
  }),
  beforeLoad: async ({ context, search }) => {
    // Signed in already: go on. Always asks the server, the cache may be older than the session.
    const me = await context.queryClient
      .fetchQuery({ ...meQuery, staleTime: 0, retry: false })
      .catch(() => null);
    if (me) throw redirect({ href: safeRedirect(search.redirect), replace: true });
  },
  component: SignInPage,
});
