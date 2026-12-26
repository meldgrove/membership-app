import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Send } from "lucide-react";
import { toast } from "sonner";
import { emailSettingsSchema, type EmailIntegration, type MailSecurity } from "@membership/shared/api/admin";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useT } from "@membership/client/i18n";
import { Alert, AlertDescription } from "@meldgrove/ui/alert";
import { Button } from "@meldgrove/ui/button";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Spinner } from "@meldgrove/ui/spinner";
import { FormDialog } from "@/components/form-dialog";
import { SelectField, TextField } from "@/components/form-fields";
import { Loaded } from "@/components/load-error";
import { Section } from "@/components/section";
import { StatusBadge } from "@/components/status";
import { useMe } from "@/hooks/use-me";
import { useFormErrors } from "@/lib/form";
import { common } from "@/lib/texts";
import { emailQuery, useChangeEmail, useTestEmail } from "./api";

const messages = defineMessages({
  de: {
    title: "Integrationen",
    description: "Dienste, mit denen die App verbunden ist.",
    email: "Transaktions-E-Mails",
    emailText: "Anmeldecodes, Einladungen, Erinnerungen und Antworten an Mitglieder.",
    source: "Eingestellt",
    app: "Hier",
    server: "Vom Server vorgegeben",
    unreadable:
      "Das gespeicherte Passwort lässt sich nicht mehr lesen, weil sich AUTH_SECRET geändert hat. Bis du es neu eingibst, gilt die Vorgabe des Servers.",
    host: "Mailserver",
    port: "Port",
    security: "Verschlüsselung",
    starttls: "STARTTLS (meist Port 587)",
    tls: "TLS (meist Port 465)",
    user: "Benutzer",
    userHint: "Leer lassen, wenn der Mailserver keine Anmeldung braucht.",
    password: "Passwort",
    passwordHint:
      "Leer lassen, um das gespeicherte zu behalten. Änderst du Mailserver, Port, Verschlüsselung oder Benutzer, gib es neu ein.",
    sender: "Absender",
    fromName: "Name des Absenders",
    fromEmail: "E-Mail-Adresse des Absenders",
    editTitle: "E-Mail-Versand einstellen",
    editText:
      "Vor dem Speichern geht eine Test-E-Mail an {email}. Die Angaben gelten erst, wenn der Mailserver sie annimmt.",
    testAndSave: "Testen und speichern",
    saved: "Gespeichert. Test-E-Mail an {email} verschickt",
    test: "Test-E-Mail senden",
    tested: "Test-E-Mail an {email} verschickt",
    reset: "Vorgabe des Servers verwenden",
    resetTitle: "Vorgabe des Servers verwenden?",
    resetText:
      "E-Mails gehen dann über {host}. Die Angaben von hier werden gelöscht, sobald eine Test-E-Mail an {email} verschickt ist.",
    resetDone: "Es gilt wieder die Vorgabe des Servers",
  },
  en: {
    title: "Integrations",
    description: "Services this app is connected to.",
    email: "Transactional emails",
    emailText: "Sign-in codes, invitations, reminders and replies to members.",
    source: "Set",
    app: "Here",
    server: "By the server",
    unreadable:
      "The saved password can no longer be read because AUTH_SECRET has changed. Until you enter it again, the server's default applies.",
    host: "Mail server",
    port: "Port",
    security: "Encryption",
    starttls: "STARTTLS (usually port 587)",
    tls: "TLS (usually port 465)",
    user: "User",
    userHint: "Leave empty if the mail server needs no sign-in.",
    password: "Password",
    passwordHint:
      "Leave empty to keep the saved one. If you change the mail server, port, encryption or user, enter it again.",
    sender: "Sender",
    fromName: "Name of the sender",
    fromEmail: "Email address of the sender",
    editTitle: "Set up how emails are sent",
    editText:
      "Before saving, a test email goes to {email}. The settings apply only once the mail server accepts it.",
    testAndSave: "Test and save",
    saved: "Saved. Test email sent to {email}",
    test: "Send test email",
    tested: "Test email sent to {email}",
    reset: "Use the server's default",
    resetTitle: "Use the server's default?",
    resetText:
      "Emails then go through {host}. The settings made here are deleted once a test email to {email} has been sent.",
    resetDone: "The server's default applies again",
  },
});

const PORTS: Record<MailSecurity, string> = { starttls: "587", tls: "465" };

function EmailDialog({ email, onClose }: { email: EmailIntegration; onClose: () => void }) {
  const t = useT(messages);
  const me = useMe();
  const change = useChangeEmail();
  const errors = useFormErrors();
  const [form, setForm] = useState(() => {
    const { host, port, security, fromName, fromEmail } = email.app ?? email.server;
    const user = email.app?.user ?? "";
    return { host, port: String(port), security, user, password: "", fromName, fromEmail };
  });
  const set = (changes: Partial<typeof form>) => setForm({ ...form, ...changes });
  const submit = () => {
    const input = errors.check(emailSettingsSchema, { ...form, port: Number(form.port) });
    if (!input) return;
    change.mutate(input, {
      onSuccess: () => {
        toast.success(t("saved", { email: me.email }));
        onClose();
      },
      onError: (error) => errors.fail(error, { password_needed: "password" }),
    });
  };
  return (
    <FormDialog
      title={t("editTitle")}
      description={t("editText", { email: me.email })}
      submitLabel={t("testAndSave")}
      pending={change.isPending}
      error={errors.form}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t("host")}
        placeholder="mail.example.org"
        autoComplete="off"
        value={form.host}
        error={errors.fields.host}
        onChange={(event) => set({ host: event.target.value })}
      />
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <SelectField
          label={t("security")}
          value={form.security}
          onChange={(security) =>
            // Move along from one usual port to the other; keep an unusual one.
            set({ security, port: form.port === PORTS[form.security] ? PORTS[security] : form.port })
          }
          options={[
            { value: "starttls", label: t("starttls") },
            { value: "tls", label: t("tls") },
          ]}
        />
        <TextField
          label={t("port")}
          type="number"
          min={1}
          max={65535}
          inputMode="numeric"
          value={form.port}
          error={errors.fields.port}
          onChange={(event) => set({ port: event.target.value })}
        />
      </div>
      <TextField
        label={t("user")}
        hint={t("userHint")}
        autoComplete="off"
        value={form.user}
        error={errors.fields.user}
        onChange={(event) => set({ user: event.target.value })}
      />
      <TextField
        label={t("password")}
        hint={email.app?.hasPassword ? t("passwordHint") : undefined}
        type="password"
        autoComplete="new-password"
        value={form.password}
        error={errors.fields.password}
        onChange={(event) => set({ password: event.target.value })}
      />
      <TextField
        label={t("fromName")}
        autoComplete="off"
        value={form.fromName}
        error={errors.fields.fromName}
        onChange={(event) => set({ fromName: event.target.value })}
      />
      <TextField
        label={t("fromEmail")}
        type="email"
        autoComplete="off"
        value={form.fromEmail}
        error={errors.fields.fromEmail}
        onChange={(event) => set({ fromEmail: event.target.value })}
      />
    </FormDialog>
  );
}

function Row(props: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="text-right wrap-anywhere">{props.children}</dd>
    </>
  );
}

function EmailDetails({ email }: { email: EmailIntegration }) {
  const t = useT(messages);
  const me = useMe();
  const errorMessage = useErrorMessage();
  const change = useChangeEmail();
  const test = useTestEmail();
  const [resetting, setResetting] = useState(false);
  const fromApp = email.active === "app" ? email.app : null;
  const { host, port, security, fromName, fromEmail } = fromApp ?? email.server;
  const report = (text: string) => ({
    onSuccess: () => toast.success(text),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  });
  return (
    <>
      {email.app && !fromApp ? (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{t("unreadable")}</AlertDescription>
        </Alert>
      ) : null}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2.5 text-sm">
        <Row label={t("source")}>
          <StatusBadge tone={fromApp ? "good" : "quiet"}>{t(email.active)}</StatusBadge>
        </Row>
        <Row label={t("host")}>{`${host}:${port}`}</Row>
        <Row label={t("security")}>{security === "tls" ? "TLS" : "STARTTLS"}</Row>
        {fromApp?.user ? <Row label={t("user")}>{fromApp.user}</Row> : null}
        <Row label={t("sender")}>{fromName ? `${fromName} <${fromEmail}>` : fromEmail}</Row>
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={test.isPending}
          onClick={() => test.mutate(undefined, report(t("tested", { email: me.email })))}
        >
          {test.isPending ? <Spinner /> : <Send aria-hidden />}
          {t("test")}
        </Button>
        {email.app ? (
          <Button variant="ghost" size="sm" onClick={() => setResetting(true)}>
            {t("reset")}
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={resetting}
        onOpenChange={setResetting}
        title={t("resetTitle")}
        description={t("resetText", { host: email.server.host, email: me.email })}
        confirmLabel={t("reset")}
        onConfirm={() => change.mutateAsync(null, report(t("resetDone")))}
      />
    </>
  );
}

function EmailCard() {
  const t = useT(messages);
  const tc = useT(common);
  const email = useQuery(emailQuery);
  const [editing, setEditing] = useState(false);
  return (
    <Section
      title={t("email")}
      description={t("emailText")}
      action={
        <Button variant="outline" size="sm" disabled={!email.data} onClick={() => setEditing(true)}>
          <Pencil aria-hidden />
          {tc("edit")}
        </Button>
      }
    >
      <Loaded query={email}>{(data) => <EmailDetails email={data} />}</Loaded>
      {editing && email.data ? <EmailDialog email={email.data} onClose={() => setEditing(false)} /> : null}
    </Section>
  );
}

/** One card per integration. */
export function IntegrationsPage() {
  const t = useT(messages);
  return (
    <Page className="max-w-3xl">
      <PageHeader title={t("title")} description={t("description")} />
      <EmailCard />
    </Page>
  );
}
