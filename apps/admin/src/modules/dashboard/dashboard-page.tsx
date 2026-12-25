import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { AdminDashboard, Kpi } from "@membership/shared/api/admin";
import { api } from "@membership/client/api";
import { useFormatter } from "@membership/client/format";
import { defineMessages, useLocale, useT } from "@membership/client/i18n";
import { CountChart } from "@membership/client/charts";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { ChartSection } from "@/components/chart-section";
import { ROW_LINK } from "@/components/data-table";
import { Loaded } from "@/components/load-error";
import { Section, SectionEmpty } from "@/components/section";
import { ShareBar } from "@/components/share-bar";
import { Moment } from "@/components/status";
import { useMe } from "@/hooks/use-me";
import { common } from "@/lib/texts";
import { InboxIcon } from "@/modules/inbox/inbox-row";
import { inboxText } from "@/modules/inbox/text";
import { logText } from "@/modules/log/text";

const messages = defineMessages({
  de: {
    title: "Übersicht",
    greeting: "Hallo {name}",
    description: "So steht es gerade um die Community.",
    organizations: "Organisationen",
    members: "Mitglieder",
    activeMembers: "Aktiv in den letzten 30 Tagen",
    runningExperiments: "Laufende Experimente",
    more: "{count} mehr als vor 30 Tagen",
    less: "{count} weniger als vor 30 Tagen",
    same: "So viele wie vor 30 Tagen",
    unknown: "Noch kein Vergleich",
    inbox: "Offen im Posteingang",
    allInbox: "Alle {count} ansehen",
    allInbox_one: "Posteingang öffnen",
    inboxEmpty: "Alles erledigt",
    inboxEmptyText: "Gerade braucht niemand etwas von euch.",
    growth: "Mitglieder in den letzten 12 Monaten",
    growthText: "Menschen, die sich schon einmal angemeldet haben, am Ende jedes Monats.",
    month: "Monat",
    rounds: "Laufende Runden",
    roundsEmpty: "Gerade läuft keine Runde",
    roundsEmptyText: "Runden starten die Organisationen selbst oder die App nach Zeitplan.",
    round: "Runde {number}, geplant bis {date}",
    recent: "Zuletzt passiert",
    allRecent: "Protokoll öffnen",
  },
  en: {
    title: "Overview",
    greeting: "Hello {name}",
    description: "How the community is doing right now.",
    organizations: "Organizations",
    members: "Members",
    activeMembers: "Active in the last 30 days",
    runningExperiments: "Running experiments",
    more: "{count} more than 30 days ago",
    less: "{count} fewer than 30 days ago",
    same: "As many as 30 days ago",
    unknown: "Nothing to compare yet",
    inbox: "Open in the inbox",
    allInbox: "Show all {count}",
    allInbox_one: "Open the inbox",
    inboxEmpty: "All done",
    inboxEmptyText: "Nobody needs anything from you right now.",
    growth: "Members over the last 12 months",
    growthText: "People who have signed in at least once, at the end of each month.",
    month: "Month",
    rounds: "Open rounds",
    roundsEmpty: "No round is open",
    roundsEmptyText: "Organizations start rounds themselves, or the app does on schedule.",
    round: "Round {number}, planned until {date}",
    recent: "Latest activity",
    allRecent: "Open the log",
  },
});

function KpiTile(props: { label: string; kpi: Kpi; href: string }) {
  const t = useT(messages);
  const format = useFormatter();
  const { value, previous } = props.kpi;
  const change = previous === null ? null : value - previous;
  return (
    <Card className="hover:bg-muted/40 relative gap-1 px-4 py-4 transition-colors">
      <p className="text-muted-foreground text-sm">
        <Link to={props.href} className={`${ROW_LINK} font-normal after:rounded-xl`}>
          {props.label}
        </Link>
      </p>
      <p className="text-3xl font-semibold tracking-tight">{format.number(value)}</p>
      <p className="text-muted-foreground text-xs">
        {change === null
          ? t("unknown")
          : change === 0
            ? t("same")
            : t(change > 0 ? "more" : "less", { count: format.number(Math.abs(change)) })}
      </p>
    </Card>
  );
}

function MoreLink(props: { to: string; children: ReactNode }) {
  return (
    <Button variant="ghost" size="sm" className="-mr-3" asChild>
      <Link to={props.to}>
        {props.children}
        <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}

function InboxCard({ inbox }: { inbox: AdminDashboard["inbox"] }) {
  const t = useT(messages);
  const locale = useLocale();
  return (
    <Section
      title={t("inbox")}
      flush
      action={
        inbox.open > 0 ? <MoreLink to="/inbox">{t("allInbox", { count: inbox.open })}</MoreLink> : undefined
      }
    >
      {inbox.items.length > 0 ? (
        <ul>
          {inbox.items.map((item) => (
            <li
              key={item.id}
              className="hover:bg-muted/40 relative flex gap-3 border-b px-4 py-3 text-sm last:border-b-0"
            >
              <InboxIcon type={item.type} />
              <div className="min-w-0">
                <Link to={item.href} className={`${ROW_LINK} wrap-break-word`}>
                  {inboxText(item, locale).what}
                </Link>
                <p className="text-muted-foreground text-xs">
                  <Moment iso={item.createdAt} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <SectionEmpty title={t("inboxEmpty")}>{t("inboxEmptyText")}</SectionEmpty>
      )}
    </Section>
  );
}

function RoundsCard({ rounds }: { rounds: AdminDashboard["openRounds"] }) {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  return (
    <Section title={t("rounds")} flush>
      {rounds.length > 0 ? (
        <ul>
          {rounds.map((round) => (
            <li
              key={round.organization.id}
              className="hover:bg-muted/40 relative grid gap-2 border-b px-4 py-3 text-sm last:border-b-0"
            >
              <div className="flex items-baseline justify-between gap-4">
                <div className="min-w-0">
                  <Link to={`/organizations/${round.organization.id}`} className={ROW_LINK}>
                    {round.organization.name}
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    {t("round", { number: round.number, date: format.date(round.dueOn) })}
                  </p>
                </div>
                <span className="shrink-0 tabular-nums">
                  {tc("of", { part: round.answered, whole: round.total })}
                </span>
              </div>
              <ShareBar part={round.answered} whole={round.total} />
            </li>
          ))}
        </ul>
      ) : (
        <SectionEmpty title={t("roundsEmpty")}>{t("roundsEmptyText")}</SectionEmpty>
      )}
    </Section>
  );
}

function RecentCard({ entries }: { entries: AdminDashboard["recent"] }) {
  const t = useT(messages);
  const locale = useLocale();
  if (entries.length === 0) return null;
  return (
    <Section title={t("recent")} flush action={<MoreLink to="/log">{t("allRecent")}</MoreLink>}>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id} className="border-b px-4 py-2.5 text-sm last:border-b-0">
            <p className="line-clamp-2 wrap-break-word">{logText(entry, locale)}</p>
            <p className="text-muted-foreground text-xs">
              <Moment iso={entry.at} />
              {entry.organization ? ` · ${entry.organization.name}` : null}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function DashboardPage() {
  const t = useT(messages);
  const format = useFormatter();
  const { name } = useMe();
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: ({ signal }) => api.get<AdminDashboard>("/dashboard", undefined, { signal }),
    refetchInterval: 60_000,
  });
  const firstName = name.trim().split(/\s+/)[0];
  return (
    <Page>
      <PageHeader
        title={firstName ? t("greeting", { name: firstName }) : t("title")}
        description={t("description")}
      />
      <Loaded query={dashboard}>
        {(data) => (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <KpiTile label={t("organizations")} kpi={data.organizations} href="/organizations" />
              <KpiTile label={t("members")} kpi={data.members} href="/members" />
              <KpiTile label={t("activeMembers")} kpi={data.activeMembers} href="/analytics" />
              <KpiTile label={t("runningExperiments")} kpi={data.runningExperiments} href="/analytics" />
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <div className="grid min-w-0 gap-6">
                <InboxCard inbox={data.inbox} />
                <RoundsCard rounds={data.openRounds} />
              </div>
              <div className="grid min-w-0 gap-6">
                <ChartSection
                  title={t("growth")}
                  description={t("growthText")}
                  columns={[t("month"), t("members"), t("organizations")]}
                  rows={data.growth.map((entry) => [
                    format.month(entry.month),
                    format.number(entry.members),
                    format.number(entry.organizations),
                  ])}
                >
                  <CountChart
                    kind="line"
                    seriesLabel={t("members")}
                    data={data.growth.map((entry) => ({
                      label: format.month(entry.month),
                      value: entry.members,
                    }))}
                  />
                </ChartSection>
                <RecentCard entries={data.recent} />
              </div>
            </div>
          </>
        )}
      </Loaded>
    </Page>
  );
}
