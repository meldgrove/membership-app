import { useEffect } from "react";
import { Link, Outlet, useRouter, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { AppFrame, type FrameLink } from "@meldgrove/ui/app-frame";
import { useThemePreference } from "@meldgrove/ui/theme";
import { AppTile } from "@membership/client/app-tile";
import { useFormatter } from "@membership/client/format";
import { defineMessages, useT } from "@membership/client/i18n";
import { authClient } from "@/lib/auth-client";
import { Notice } from "@/components/parts";
import { supportQuery } from "@/modules/support/api";
import { useConfig, useMe } from "./me";
import { NAVIGATION, navMessages } from "./navigation";
import { useCrumbs } from "./page";
import { Welcome } from "./welcome";

const messages = defineMessages({
  de: {
    paused: "Eure Mitgliedschaft pausiert",
    ended: "Eure Mitgliedschaft ist beendet",
    endedOn: "Eure Mitgliedschaft endete am {date}",
    readOnly:
      "Ihr könnt alles lesen und herunterladen, aber nichts ändern. Bei Fragen schreibt uns unter Hilfe.",
  },
  en: {
    paused: "Your membership is paused",
    ended: "Your membership has ended",
    endedOn: "Your membership ended on {date}",
    readOnly:
      "You can read and download everything, but not change anything. If you have questions, write to us under Help.",
  },
});

// `exact`: otherwise every link that the address starts with counts as the current page.
const AppLink: FrameLink = ({ href, ...props }) => (
  <Link to={href} activeOptions={{ exact: true }} {...props} />
);

/** Says why nothing can be changed while the membership is paused or over. */
function MembershipBanner() {
  const t = useT(messages);
  const format = useFormatter();
  const organization = useMe().organization;
  if (!organization || organization.state === "active") return null;
  const { state, membershipEnd } = organization;
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-4 md:px-6">
      <Notice
        icon={<Lock aria-hidden />}
        title={
          state === "ended" && membershipEnd ? t("endedOn", { date: format.date(membershipEnd) }) : t(state)
        }
      >
        {t("readOnly")}
      </Notice>
    </div>
  );
}

/** The signed-in app: asks for a name first, then shows the frame with the pages. */
export function AppLayout() {
  const me = useMe();
  const t = useT(navMessages);
  const { appName } = useConfig();
  const router = useRouter();
  const location = useRouterState({ select: (state) => state.location });
  const [theme, setTheme] = useThemePreference();
  const { crumbs, CrumbsProvider, setCrumbs } = useCrumbs();
  const threads = useQuery({ ...supportQuery, enabled: Boolean(me.organization && me.name) }).data?.threads;
  const unread = threads?.filter((thread) => thread.unread).length ?? 0;

  // The link that was clicked may be gone with the old page. Keep the keyboard in the page.
  useEffect(() => {
    if (document.activeElement === document.body)
      document.getElementById("main")?.focus({ preventScroll: true });
  }, [location.pathname]);

  if (!me.name.trim()) return <Welcome />;

  const signOut = async () => {
    await authClient.signOut();
    window.location.assign("/sign-in");
  };

  return (
    <CrumbsProvider value={setCrumbs}>
      <AppFrame
        app={{ name: appName, icon: AppTile() }}
        nav={[
          {
            items: NAVIGATION.filter((item) => me.organization || item.href === "/").map((item) => ({
              label: t(item.key),
              href: item.href,
              shortcut: item.shortcut,
              badge:
                item.key === "support" && unread > 0 ? (
                  <>
                    <span aria-hidden="true">{unread}</span>
                    <span className="sr-only">{t("unread", { count: unread })}</span>
                  </>
                ) : undefined,
            })),
          },
        ]}
        pathname={location.href}
        link={AppLink}
        navigate={(href) => void router.navigate({ to: href })}
        user={{ name: me.name }}
        theme={theme}
        onThemeChange={setTheme}
        settingsHref="/settings"
        onSignOut={() => void signOut()}
        breadcrumbs={crumbs}
      >
        <MembershipBanner />
        <Outlet />
      </AppFrame>
    </CrumbsProvider>
  );
}
