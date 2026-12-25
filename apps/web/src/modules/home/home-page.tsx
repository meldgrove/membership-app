import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Building2, Check } from "lucide-react";
import type { ClosedRound, Home } from "@membership/shared/api/member";
import { MIN_RESPONDENTS } from "@membership/shared/scoring";
import { Button } from "@meldgrove/ui/button";
import { EmptyState } from "@meldgrove/ui/states";
import { cn } from "@meldgrove/ui/utils";
import { api } from "@membership/client/api";
import { ScoreRadar } from "@membership/client/charts";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { useConfig, useMe } from "@/app/me";
import { AppPage } from "@/app/page";
import { QueryView, Section } from "@/components/parts";
import { ScoreTable, useScoreSeries } from "@/components/scores";
import { RoundProgress } from "@/modules/check/check-page";
import { RunRows } from "@/modules/experiments/cards";
import { messages } from "./messages";
import { TasksSection } from "./tasks";

const homeQuery = queryOptions({ queryKey: ["home"], queryFn: () => api.get<Home>("/home") });

/** Before the first results: what will happen, and how far it is. */
function StartSection({ home }: { home: Home }) {
  const t = useT(messages);
  const { openRound: round, people } = home;
  const steps = [
    {
      title: t("how1"),
      text: t("how1Text"),
      state: t("how1State", { count: people }),
      done: people >= MIN_RESPONDENTS,
    },
    {
      title: t("how2"),
      text: t("how2Text"),
      state: round ? t("how2State", { count: round.respondents, of: round.invited }) : null,
      done: false,
    },
    { title: t("how3"), text: t("how3Text"), state: null, done: false },
  ];
  return (
    <Section title={t("howTitle")}>
      <ol className="grid gap-x-8 gap-y-6 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-4 text-sm md:flex-col md:gap-3">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full border font-semibold tabular-nums",
                step.done && "border-transparent bg-(--series-now) text-white dark:text-black",
              )}
            >
              {step.done ? <Check className="size-4" aria-label={t("done")} /> : index + 1}
            </span>
            <div className="space-y-1">
              <h3 className="font-medium">{step.title}</h3>
              <p className="text-muted-foreground text-pretty">{step.text}</p>
              {step.state ? <p className="pt-1 font-medium">{step.state}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function StandingSection({ home, latest }: { home: Home; latest: ClosedRound }) {
  const t = useT(messages);
  const format = useFormatter();
  const series = useScoreSeries(home.results);
  return (
    <Section
      title={t("standing")}
      description={t("standingText", {
        number: latest.number,
        date: format.date(latest.closedAt),
        count: latest.respondents,
        of: latest.invited,
      })}
      action={<SectionLink to="/results">{t("allResults")}</SectionLink>}
    >
      <div className="grid items-center gap-x-10 gap-y-6 lg:grid-cols-2">
        <ScoreRadar series={series} />
        <ScoreTable results={home.results} />
      </div>
    </Section>
  );
}

function SectionLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link to={to}>{children}</Link>
    </Button>
  );
}

function RoundSection({ home }: { home: Home }) {
  const t = useT(messages);
  const format = useFormatter();
  const round = home.openRound;
  return (
    <Section title={t("round")} action={<SectionLink to="/check">{t("toCheck")}</SectionLink>}>
      {round ? (
        <div className="grid gap-4">
          <p className="text-sm font-medium">
            {t("roundOpen", { number: round.number, date: format.date(round.dueOn) })}
          </p>
          <RoundProgress round={round} />
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          {home.nextRoundOn ? t("nextRound", { date: format.date(home.nextRoundOn) }) : t("noRound")}
        </p>
      )}
    </Section>
  );
}

function RunsSection({ home }: { home: Home }) {
  const t = useT(messages);
  const running = home.runs.filter((run) => run.status === "running");
  return (
    <Section
      title={t("experiments")}
      action={<SectionLink to="/experiments">{t("findExperiment")}</SectionLink>}
    >
      {running.length > 0 ? (
        <RunRows runs={running} />
      ) : (
        <p className="text-muted-foreground text-sm">{t("noExperiments")}</p>
      )}
    </Section>
  );
}

function OrganizationHome() {
  const query = useQuery(homeQuery);
  return (
    <QueryView query={query}>
      {(home) => {
        const latest = home.results.rounds.at(-1);
        return (
          <>
            <TasksSection home={home} />
            {latest ? <StandingSection home={home} latest={latest} /> : <StartSection home={home} />}
            {latest || home.runs.length > 0 ? (
              <div className="grid items-start gap-6 lg:grid-cols-2">
                <RoundSection home={home} />
                <RunsSection home={home} />
              </div>
            ) : null}
          </>
        );
      }}
    </QueryView>
  );
}

export function HomePage() {
  const t = useT(messages);
  const me = useMe();
  const { adminUrl } = useConfig();
  return (
    <AppPage
      title={t("title")}
      heading={t("hello", { name: me.name.trim().split(/\s+/)[0]! })}
      description={me.organization?.name}
    >
      {me.organization ? (
        <OrganizationHome />
      ) : (
        <EmptyState
          icon={<Building2 />}
          title={t("noOrganization")}
          description={t("noOrganizationText")}
          action={
            <Button asChild>
              <a href={adminUrl}>
                {t("openAdmin")}
                <ArrowUpRight />
              </a>
            </Button>
          }
        />
      )}
    </AppPage>
  );
}
