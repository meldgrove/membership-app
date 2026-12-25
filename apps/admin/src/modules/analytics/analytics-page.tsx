import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Analytics } from "@membership/shared/api/admin";
import { DIMENSION_LABELS, DIMENSIONS } from "@membership/shared/dimensions";
import { MIN_PEERS } from "@membership/shared/scoring";
import { api } from "@membership/client/api";
import { CountChart, CountComparison, ScoreRadar } from "@membership/client/charts";
import { useFormatter } from "@membership/client/format";
import { useLocalized, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { ToggleGroup, ToggleGroupItem } from "@meldgrove/ui/toggle-group";
import { cn } from "@meldgrove/ui/utils";
import { ChartSection } from "@/components/chart-section";
import { Loaded } from "@/components/load-error";
import { Section } from "@/components/section";
import { BarRow, ShareBar } from "@/components/share-bar";
import { messages } from "./messages";

export const PERIODS = [3, 6, 12] as const;
export type Period = (typeof PERIODS)[number];

const ENGAGEMENT_SHOWN = 10;

function EngagementSection({ rows }: { rows: Analytics["engagement"] }) {
  const t = useT(messages);
  const format = useFormatter();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, ENGAGEMENT_SHOWN);
  return (
    <Section title={t("engagementTitle")} description={t("engagementText")}>
      {rows.length > 0 ? (
        <>
          <ul className="grid gap-4">
            {shown.map((row) => (
              <BarRow
                key={row.id}
                label={
                  <Link
                    to={`/organizations/${row.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {row.name}
                  </Link>
                }
                value={`${format.percent(row.members ? row.active / row.members : 0)} (${row.active}/${row.members})`}
                part={row.active}
                whole={row.members}
              />
            ))}
          </ul>
          {rows.length > ENGAGEMENT_SHOWN && !all ? (
            <Button variant="outline" size="sm" className="mt-4" onClick={() => setAll(true)}>
              {t("showAll", { count: rows.length })}
            </Button>
          ) : null}
        </>
      ) : (
        <p className="text-muted-foreground text-sm">{t("engagementEmpty")}</p>
      )}
    </Section>
  );
}

function Charts({ data }: { data: Analytics }) {
  const t = useT(messages);
  const localized = useLocalized();
  const format = useFormatter();
  const { months, weeks, funnel, outcomes, scores, passkeys, engagement } = data;
  const steps = [
    "organizations",
    "withFirstRound",
    "withResults",
    "withExperiment",
    "withSecondRound",
  ] as const;
  const results = ["worked", "partly", "not", "stopped"] as const;
  const finished = results.reduce((sum, key) => sum + outcomes[key], 0);
  const scored = DIMENSIONS.some((key) => scores[key] !== null);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ChartSection
        title={t("membersTitle")}
        description={t("membersText")}
        columns={[t("month"), t("members"), t("activeMembers")]}
        rows={months.map((entry) => [
          format.month(entry.month),
          format.number(entry.members),
          format.number(entry.active),
        ])}
      >
        <CountComparison
          kind="line"
          labels={{ now: t("members"), peers: t("activeMembers") }}
          data={months.map((entry) => ({
            label: format.month(entry.month),
            now: entry.members,
            peers: entry.active,
          }))}
        />
      </ChartSection>
      <ChartSection
        title={t("weeksTitle")}
        description={t("weeksText")}
        columns={[t("week"), t("active")]}
        rows={weeks.map((entry) => [format.date(entry.week), format.number(entry.active)])}
      >
        <CountChart
          kind="bar"
          className="h-59"
          seriesLabel={t("active")}
          data={weeks.map((entry) => ({
            label: format.date(entry.week).replace(/\/?\d{4}$/, ""),
            value: entry.active,
          }))}
        />
      </ChartSection>
      <ChartSection
        title={t("participationTitle")}
        description={t("participationText")}
        columns={[t("month"), t("participation")]}
        rows={months.map((entry) => [
          format.month(entry.month),
          entry.participation === null ? "–" : format.percent(entry.participation),
        ])}
      >
        <CountChart
          kind="bar"
          percent
          className="h-59"
          seriesLabel={t("participation")}
          data={months.map((entry) => ({ label: format.month(entry.month), value: entry.participation }))}
        />
      </ChartSection>
      <ChartSection
        title={t("experimentsTitle")}
        columns={[t("month"), t("started"), t("finished")]}
        rows={months.map((entry) => [
          format.month(entry.month),
          format.number(entry.experimentsStarted),
          format.number(entry.experimentsFinished),
        ])}
      >
        <CountComparison
          kind="bar"
          labels={{ now: t("started"), peers: t("finished") }}
          data={months.map((entry) => ({
            label: format.month(entry.month),
            now: entry.experimentsStarted,
            peers: entry.experimentsFinished,
          }))}
        />
      </ChartSection>
      <Section title={t("funnelTitle")} description={t("funnelText")}>
        <ul className="grid gap-4">
          {steps.map((step) => (
            <BarRow
              key={step}
              label={t(step)}
              value={<span className="text-foreground font-medium">{format.number(funnel[step])}</span>}
              part={funnel[step]}
              whole={funnel.organizations}
            />
          ))}
        </ul>
      </Section>
      <Section title={t("outcomesTitle")} description={t("outcomesText")}>
        {finished > 0 ? (
          <ul className="grid gap-4">
            {results.map((key) => (
              <BarRow
                key={key}
                label={t(key)}
                value={<span className="text-foreground font-medium">{format.number(outcomes[key])}</span>}
                part={outcomes[key]}
                whole={finished}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{t("outcomesEmpty")}</p>
        )}
      </Section>
      {scored ? (
        <ChartSection
          title={t("scoresTitle")}
          description={t("scoresText")}
          columns={[t("dimension"), t("average")]}
          rows={DIMENSIONS.map((key) => [localized(DIMENSION_LABELS[key]), format.score(scores[key])])}
        >
          <ScoreRadar series={[{ key: "now", label: t("average"), scores }]} />
        </ChartSection>
      ) : (
        <Section title={t("scoresTitle")}>
          <p className="text-muted-foreground text-sm">{t("scoresEmpty", { count: MIN_PEERS })}</p>
        </Section>
      )}
      <div className="grid content-start gap-6">
        <Section title={t("passkeysTitle")} description={t("passkeysText")}>
          {passkeys.members > 0 ? (
            <div className="grid gap-2">
              <p className="flex items-baseline gap-3">
                <span className="text-3xl font-semibold tracking-tight">
                  {format.percent(passkeys.with / passkeys.members)}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t("passkeys", {
                    part: format.number(passkeys.with),
                    whole: format.number(passkeys.members),
                  })}
                </span>
              </p>
              <ShareBar part={passkeys.with} whole={passkeys.members} className="h-2" />
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">{t("noMembers")}</p>
          )}
        </Section>
        <EngagementSection rows={engagement} />
      </div>
    </div>
  );
}

export function AnalyticsPage(props: { months: Period; onMonths: (months: Period) => void }) {
  const { months, onMonths } = props;
  const t = useT(messages);
  const analytics = useQuery({
    queryKey: ["analytics", months],
    queryFn: ({ signal }) => api.get<Analytics>("/analytics", { months }, { signal }),
    placeholderData: keepPreviousData,
  });
  return (
    <Page>
      <PageHeader title={t("title")} description={t("description")} />
      <ToggleGroup
        type="single"
        variant="outline"
        aria-label={t("period")}
        value={String(months)}
        // Choosing the active one again would leave no period.
        onValueChange={(value) => value && onMonths(Number(value) as Period)}
      >
        {PERIODS.map((count) => (
          <ToggleGroupItem key={count} value={String(count)} className="px-3">
            {t("months", { count })}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Loaded query={analytics}>
        {(data) => (
          <div className={cn("transition-opacity", analytics.isPlaceholderData && "opacity-60")}>
            <Charts data={data} />
          </div>
        )}
      </Loaded>
    </Page>
  );
}
