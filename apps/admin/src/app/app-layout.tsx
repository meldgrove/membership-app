import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useRouter, useRouterState } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import type { MemberRow, OrganizationRow } from "@membership/shared/api/admin";
import type { Page } from "@membership/shared/api/common";
import { hasAdminRole } from "@membership/shared/roles";
import { api } from "@membership/client/api";
import { AppTile } from "@membership/client/app-tile";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useLocalized, useT } from "@membership/client/i18n";
import { AppFrame, type FrameLink, type NavGroup, type SearchResult } from "@meldgrove/ui/app-frame";
import { Button } from "@meldgrove/ui/button";
import { useThemePreference } from "@meldgrove/ui/theme";
import { useMe } from "@/hooks/use-me";
import { signOut } from "@/lib/session";
import { experimentsQuery } from "@/modules/content/api";
import { useOpenCount } from "@/modules/inbox/api";
import { organizationQuery } from "@/modules/organizations/api";
import { threadQuery } from "@/modules/support/api";
import { crumbsFor, NAVIGATION, navMessages } from "./navigation";

// `exact`: otherwise every link the address starts with counts as the current page.
const AppLink: FrameLink = ({ href, ...props }) => (
  <Link to={href} activeOptions={{ exact: true }} {...props} />
);

/** The name of the organization, message or experiment a page is about, once loaded. */
function useRecordName(pathname: string): string | undefined {
  const localized = useLocalized();
  const [, area, , experimentId] = pathname.split("/");
  const id = pathname.split("/")[2] ?? "";
  const organization = useQuery({
    ...organizationQuery(id),
    enabled: area === "organizations" && Boolean(id),
  });
  const thread = useQuery({ ...threadQuery(id), enabled: area === "support" && Boolean(id) });
  const experiments = useQuery({ ...experimentsQuery, enabled: area === "content" && Boolean(experimentId) });
  if (area === "organizations") return organization.data?.name;
  if (area === "support") return thread.data?.subject;
  const experiment = experiments.data?.experiments.find((entry) => entry.id === experimentId);
  return experiment && localized(experiment.title);
}

export function AppLayout() {
  const me = useMe();
  const t = useT(navMessages);
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const location = useRouterState({ select: (state) => state.location });
  const [theme, setTheme] = useThemePreference();
  const open = useOpenCount();
  const record = useRecordName(location.pathname);
  const name = `${me.appName} Admin`;

  const breadcrumbs = crumbsFor(location.pathname).map((crumb) =>
    "record" in crumb ? { label: record ?? "…" } : { label: t(crumb.key), href: crumb.href },
  );
  const title = breadcrumbs.at(-1)?.label;
  useEffect(() => {
    document.title = title && title !== "…" ? `${title} · ${name}` : name;
  }, [title, name]);

  const nav: NavGroup[] = NAVIGATION.filter((group) => !group.role || hasAdminRole(me.role, group.role)).map(
    (group) => ({
      label: group.key && t(group.key),
      items: group.items.map(({ key, ...item }) => ({
        ...item,
        label: t(key),
        badge: key === "inbox" && open ? format.number(open) : undefined,
      })),
    }),
  );

  const find = async (q: string, signal: AbortSignal): Promise<SearchResult[]> => {
    const [organizations, members] = await Promise.all([
      api.get<Page<OrganizationRow>>("/organizations", { q, limit: 5 }, { signal }),
      api.get<Page<MemberRow>>("/members", { q, limit: 5 }, { signal }),
    ]);
    return [
      ...organizations.items.map((row) => ({
        href: `/organizations/${row.id}`,
        title: row.name,
        kind: t("organization"),
      })),
      ...members.items.map((row) => ({
        href: `/members?q=${encodeURIComponent(row.email)}`,
        title: `${row.name || row.email} · ${row.organization.name}`,
        kind: t("member"),
      })),
    ];
  };

  return (
    <AppFrame
      app={{ name, icon: AppTile() }}
      nav={nav}
      pathname={location.href}
      link={AppLink}
      navigate={(href) => void router.navigate({ to: href })}
      user={{ name: me.name }}
      theme={theme}
      onThemeChange={setTheme}
      settingsHref="/profile"
      onSignOut={() => void signOut(queryClient).catch((error) => toast.error(errorMessage(error)))}
      breadcrumbs={breadcrumbs}
      headerEnd={
        <Button variant="ghost" size="sm" asChild>
          <a href={me.appUrl} target="_blank" rel="noopener" title={t("toApp")}>
            <span className="max-sm:sr-only">{t("toApp")}</span>
            <ExternalLink aria-hidden />
          </a>
        </Button>
      }
      search={{ find }}
    >
      <Outlet />
    </AppFrame>
  );
}
