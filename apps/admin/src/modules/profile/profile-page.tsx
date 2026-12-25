import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import type { AdminMe } from "@membership/shared/api/admin";
import type { Locale } from "@membership/shared/dimensions";
import { api } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@meldgrove/ui/card";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { AboutCard, AppearanceCard, KeyboardShortcutsCard } from "@meldgrove/ui/settings-cards";
import { useThemePreference } from "@meldgrove/ui/theme";
import { LocaleField } from "@/components/form-fields";
import { meQuery, useMe } from "@/hooks/use-me";
import { REPOSITORY_URL } from "@/lib/repository";
import { common } from "@/lib/texts";

const messages = defineMessages({
  de: {
    title: "Einstellungen",
    description: "Nur für dich, im Admin-Bereich.",
    account: "Dein Konto",
    accountText: "Name und Passkeys änderst du in der Community-App.",
    openApp: "Community-App öffnen",
    languageText: "Gilt auch in der Community-App und für E-Mails an dich.",
  },
  en: {
    title: "Settings",
    description: "Only for you, in the admin area.",
    account: "Your account",
    accountText: "You change your name and passkeys in the community app.",
    openApp: "Open the community app",
    languageText: "Also applies in the community app and to emails you get.",
  },
});

export function ProfilePage() {
  const t = useT(messages);
  const tc = useT(common);
  const me = useMe();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [theme, setTheme] = useThemePreference();
  const update = useMutation({
    mutationFn: (locale: Locale) => api.patch<AdminMe>("/me", { locale }),
    onSuccess: (updated) => queryClient.setQueryData(meQuery.queryKey, updated),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Page className="max-w-3xl">
      <PageHeader title={t("title")} description={t("description")} />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t("account")}</h2>
          </CardTitle>
          <CardDescription>{t("accountText")}</CardDescription>
          <CardAction>
            <Button variant="outline" size="sm" asChild>
              <a href={me.appUrl} target="_blank" rel="noopener">
                <span className="max-sm:sr-only">{t("openApp")}</span>
                <ExternalLink aria-hidden />
              </a>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <div className="grid gap-5">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{tc("name")}</dt>
              <dd className="wrap-break-word">{me.name || "–"}</dd>
              <dt className="text-muted-foreground">{tc("email")}</dt>
              <dd className="break-all">{me.email}</dd>
              <dt className="text-muted-foreground">{tc("role")}</dt>
              <dd>{tc(me.role)}</dd>
            </dl>
            <div className="max-w-sm">
              <LocaleField
                value={update.isPending ? update.variables : me.locale}
                hint={t("languageText")}
                onChange={(locale) => update.mutate(locale)}
              />
            </div>
          </div>
        </CardContent>
      </Card>
      <AppearanceCard value={theme} onChange={setTheme} />
      <KeyboardShortcutsCard />
      <AboutCard appName="Community" repositoryUrl={REPOSITORY_URL} />
    </Page>
  );
}
