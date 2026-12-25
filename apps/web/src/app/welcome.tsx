import { useState, type FormEvent } from "react";
import type { Locale } from "@membership/shared/dimensions";
import { Button } from "@meldgrove/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { NativeSelect, NativeSelectOption } from "@meldgrove/ui/native-select";
import { SignInPage } from "@meldgrove/ui/sign-in-page";
import { Spinner } from "@meldgrove/ui/spinner";
import { AppTile } from "@membership/client/app-tile";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useT } from "@membership/client/i18n";
import { REPOSITORY_URL } from "@/lib/repository";
import { focusField } from "@/lib/focus-field";
import { useUpdateMe } from "@/modules/settings/api";
import { useConfig, useMe } from "./me";
import { useDocumentTitle } from "./page";

const messages = defineMessages({
  de: {
    title: "Willkommen",
    organization: "Du gehörst jetzt zum Team von {name}.",
    tagline: "Schön, dass du da bist.",
    name: "Dein Name",
    nameHint: "So sehen dich die anderen in deiner Organisation.",
    nameMissing: "Gib deinen Namen ein.",
    language: "Sprache",
    start: "Los geht’s",
  },
  en: {
    title: "Welcome",
    organization: "You are now part of the team of {name}.",
    tagline: "Good to have you here.",
    name: "Your name",
    nameHint: "This is how others in your organization see you.",
    nameMissing: "Enter your name.",
    language: "Language",
    start: "Get started",
  },
});

/** The first sign-in: name and language, before anything else. */
export function Welcome() {
  const t = useT(messages);
  const me = useMe();
  const { appName } = useConfig();
  const message = useErrorMessage();
  const update = useUpdateMe();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  useDocumentTitle(t("title"));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("nameMissing"));
      return focusField("name");
    }
    setError("");
    update.mutate({ name: name.trim() }, { onError: (cause) => setError(message(cause)) });
  };

  return (
    <SignInPage
      app={{ name: appName, icon: <AppTile data-app-tile="" /> }}
      tagline={t("tagline")}
      title={t("title")}
      description={me.organization ? t("organization", { name: me.organization.name }) : undefined}
      repositoryUrl={REPOSITORY_URL}
    >
      <form onSubmit={submit} noValidate>
        <FieldGroup>
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="name">{t("name")}</FieldLabel>
            <Input
              id="name"
              autoComplete="name"
              autoFocus
              maxLength={100}
              value={name}
              aria-invalid={Boolean(error)}
              aria-describedby="name-hint name-error"
              onChange={(event) => setName(event.target.value)}
            />
            <FieldDescription id="name-hint">{t("nameHint")}</FieldDescription>
            <FieldError id="name-error">{error}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="locale">{t("language")}</FieldLabel>
            <NativeSelect
              id="locale"
              wrapperClassName="w-full"
              value={me.locale}
              onChange={(event) => update.mutate({ locale: event.target.value as Locale })}
            >
              <NativeSelectOption value="de">Deutsch</NativeSelectOption>
              <NativeSelectOption value="en">English</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? <Spinner /> : null}
            {t("start")}
          </Button>
        </FieldGroup>
      </form>
    </SignInPage>
  );
}
