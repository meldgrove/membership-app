import { useState, type FormEvent } from "react";
import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import type { Locale } from "@membership/shared/dimensions";
import { Button } from "@meldgrove/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { Label } from "@meldgrove/ui/label";
import { NativeSelect, NativeSelectOption } from "@meldgrove/ui/native-select";
import { AppearanceCard, KeyboardShortcutsCard } from "@meldgrove/ui/settings-cards";
import { Spinner } from "@meldgrove/ui/spinner";
import { Switch } from "@meldgrove/ui/switch";
import { useThemePreference } from "@meldgrove/ui/theme";
import { useErrorMessage } from "@membership/client/errors";
import { useT } from "@membership/client/i18n";
import { useConfig, useMe } from "@/app/me";
import { AppPage } from "@/app/page";
import { Section } from "@/components/parts";
import { common, useErrorToast } from "@/lib/common";
import { focusField } from "@/lib/focus-field";
import { useUpdateMe } from "./api";
import { BackupCodesSection } from "./backup-codes-section";
import { messages } from "./messages";
import { PasskeysSection } from "./passkeys-section";

function ProfileSection() {
  const t = useT(messages);
  const tc = useT(common);
  const me = useMe();
  const update = useUpdateMe();
  const message = useErrorMessage();
  const [name, setName] = useState(me.name);
  const [locale, setLocale] = useState(me.locale);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("nameMissing"));
      return focusField("name");
    }
    setError(null);
    update.mutate(
      { name: name.trim(), locale },
      { onSuccess: () => toast.success(tc("saved")), onError: (cause) => setError(message(cause)) },
    );
  };

  return (
    <Section title={t("profile")}>
      <form onSubmit={submit} noValidate>
        <FieldGroup className="max-w-md gap-5">
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="name">{t("name")}</FieldLabel>
            <Input
              id="name"
              autoComplete="name"
              maxLength={100}
              value={name}
              aria-invalid={Boolean(error)}
              aria-describedby="name-error"
              onChange={(event) => setName(event.target.value)}
            />
            <FieldError id="name-error">{error}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="locale">{t("language")}</FieldLabel>
            <NativeSelect
              id="locale"
              wrapperClassName="w-full"
              value={locale}
              onChange={(event) => setLocale(event.target.value as Locale)}
            >
              <NativeSelectOption value="de">Deutsch</NativeSelectOption>
              <NativeSelectOption value="en">English</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
            <Input
              id="email"
              value={me.email}
              readOnly
              className="bg-muted/50"
              aria-describedby="email-hint"
            />
            <FieldDescription id="email-hint">
              {t("emailHint", { help: me.organization ? t("emailHelp") : "" })}
            </FieldDescription>
          </Field>
          <Button type="submit" className="w-fit" disabled={update.isPending}>
            {update.isPending ? <Spinner /> : null}
            {tc("save")}
          </Button>
        </FieldGroup>
      </form>
    </Section>
  );
}

function RemindersSection() {
  const t = useT(messages);
  const tc = useT(common);
  const me = useMe();
  const update = useUpdateMe();
  const showError = useErrorToast();
  return (
    <Section title={t("reminders")} description={t("remindersText")}>
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="reminders" className="font-normal">
          {t("remindersLabel")}
        </Label>
        <Switch
          id="reminders"
          checked={update.isPending ? update.variables.emailReminders : me.emailReminders}
          onCheckedChange={(emailReminders) =>
            update.mutate(
              { emailReminders },
              { onSuccess: () => toast.success(tc("saved")), onError: showError },
            )
          }
        />
      </div>
    </Section>
  );
}

export function SettingsPage() {
  const t = useT(messages);
  const me = useMe();
  const { adminUrl } = useConfig();
  const [theme, setTheme] = useThemePreference();
  return (
    <AppPage narrow title={t("title")}>
      <ProfileSection />
      <PasskeysSection />
      <BackupCodesSection />
      {me.organization ? <RemindersSection /> : null}
      <AppearanceCard value={theme} onChange={setTheme} />
      <KeyboardShortcutsCard />
      {me.adminRole ? (
        <Section title={t("admin")} description={t("adminText")}>
          <Button asChild variant="outline">
            <a href={adminUrl}>
              {t("openAdmin")}
              <ArrowUpRight />
            </a>
          </Button>
        </Section>
      ) : null}
    </AppPage>
  );
}
