import { createRootRouteWithContext, Link, Outlet } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { Button } from "@meldgrove/ui/button";
import { Toaster } from "@meldgrove/ui/sonner";
import { EmptyState } from "@meldgrove/ui/states";
import { useThemePreference } from "@meldgrove/ui/theme";
import { useT } from "@membership/client/i18n";
import { LocaleProvider } from "@/app/locale";
import { useDocumentTitle } from "@/app/page";
import { common } from "@/lib/common";

function NotFound() {
  const t = useT(common);
  useDocumentTitle(t("notFound"));
  return (
    <main className="flex min-h-[70vh] items-center justify-center p-6">
      <EmptyState
        title={t("notFound")}
        description={t("notFoundText")}
        action={
          <Button asChild variant="outline">
            <Link to="/">{t("toStart")}</Link>
          </Button>
        }
      />
    </main>
  );
}

function Root() {
  // Sets the class `dark` for every page, also before sign-in.
  useThemePreference();
  return (
    <LocaleProvider>
      <Outlet />
      <Toaster closeButton />
    </LocaleProvider>
  );
}

export const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
  notFoundComponent: NotFound,
});
