import { useEffect, type ReactNode } from "react";
import { createRootRouteWithContext, Link, Outlet, useRouter } from "@tanstack/react-router";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { defineMessages, guessLocale, LocaleContext, rememberLocale, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { UIProvider } from "@meldgrove/ui/i18n";
import { Toaster } from "@meldgrove/ui/sonner";
import { EmptyState } from "@meldgrove/ui/states";
import { useThemePreference } from "@meldgrove/ui/theme";
import { LoadError } from "@/components/load-error";
import { meQuery } from "@/hooks/use-me";

const messages = defineMessages({
  de: {
    notFound: "Diese Seite gibt es nicht",
    notFoundText: "Vielleicht wurde sie gelöscht, oder die Adresse stimmt nicht.",
    back: "Zur Übersicht",
  },
  en: {
    notFound: "This page does not exist",
    notFoundText: "It may have been deleted, or the address is wrong.",
    back: "Go to the overview",
  },
});

export function LocaleProvider(props: { children: ReactNode }) {
  // Only follows the cache: the signed-in pages load it.
  const me = useQuery({ ...meQuery, enabled: false });
  const locale = me.data?.locale ?? guessLocale();
  useEffect(() => rememberLocale(locale), [locale]);
  return (
    <LocaleContext value={locale}>
      <UIProvider locale={locale}>{props.children}</UIProvider>
    </LocaleContext>
  );
}

export function NotFound() {
  const t = useT(messages);
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <EmptyState
        title={t("notFound")}
        description={t("notFoundText")}
        action={
          <Button asChild variant="outline">
            <Link to="/">{t("back")}</Link>
          </Button>
        }
      />
    </div>
  );
}

/** Something failed before a page could show: try all of it again. */
export function RouteError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <LoadError error={error} onRetry={() => void router.invalidate()} />
    </div>
  );
}

function Root() {
  useThemePreference();
  return (
    <LocaleProvider>
      <Outlet />
      <Toaster richColors closeButton />
    </LocaleProvider>
  );
}

export const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
  notFoundComponent: NotFound,
  errorComponent: ({ error }) => (
    <LocaleProvider>
      <RouteError error={error} />
    </LocaleProvider>
  ),
});
