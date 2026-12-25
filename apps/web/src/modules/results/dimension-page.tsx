import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, MessagesSquare } from "lucide-react";
import { DIMENSION_LABELS, DIMENSION_QUESTIONS } from "@membership/shared/dimensions";
import type { DimensionDetail } from "@membership/shared/api/member";
import { MIN_RESPONDENTS, type StatementResult } from "@membership/shared/scoring";
import { Badge } from "@meldgrove/ui/badge";
import { NativeSelect, NativeSelectOption } from "@meldgrove/ui/native-select";
import { DistributionBar, DistributionLegend, ScoreTrend } from "@membership/client/charts";
import { useFormatter } from "@membership/client/format";
import { useLocale, useLocalized, useT } from "@membership/client/i18n";
import { AppPage } from "@/app/page";
import { QueryView, Section, TextLink } from "@/components/parts";
import { Change, FocusBadge } from "@/components/scores";
import { common } from "@/lib/common";
import { ExperimentGrid } from "@/modules/experiments/cards";
import { dimensionQuery, resultsQuery } from "./api";
import { messages } from "./messages";
import { FewRespondentsNotice } from "./results-page";
import { dimensionRoute } from "./routes";

function ScoreSummary({ detail }: { detail: DimensionDetail }) {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  const { score } = detail.result;
  const index = detail.history.findIndex((entry) => entry.number === detail.round.number);
  const before = detail.history[index - 1]?.score ?? null;
  const facts = [
    { label: t("sinceBefore"), value: before === null ? null : <Change current={score} previous={before} /> },
    { label: tc("peersLong"), value: detail.peers === null ? null : format.score(detail.peers) },
    {
      label: t("myAverage"),
      value: detail.mine === null ? null : format.score(detail.mine),
      hint: t("onlyYou"),
    },
  ].filter((fact) => fact.value !== null);
  return (
    <Section title={t("score")}>
      <p className="flex items-baseline gap-2">
        <span className="text-5xl font-semibold tracking-tight tabular-nums">{format.score(score)}</span>
        <span className="text-muted-foreground">{t("ofFive")}</span>
      </p>
      {score === null ? <p className="text-muted-foreground mt-2 text-sm">{t("noScore")}</p> : null}
      {facts.length > 0 ? (
        <dl className="mt-6 divide-y border-t text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="flex items-start justify-between gap-4 py-3 last:pb-0">
              <dt>
                {fact.label}
                {fact.hint ? <span className="text-muted-foreground block text-xs">{fact.hint}</span> : null}
              </dt>
              <dd className="font-medium tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </Section>
  );
}

function TrendSection({ detail }: { detail: DimensionDetail }) {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  const points = detail.history.map((entry) => ({
    label: tc("round", { number: entry.number }),
    score: entry.score,
  }));
  return (
    <Section title={t("trend")} description={t("trendText")}>
      <ScoreTrend points={points} seriesLabel={t("score")} />
      <ul className="sr-only">
        {points.map((point) => (
          <li key={point.label}>
            {point.label}: {point.score === null ? tc("noValue") : format.score(point.score)}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function StatementResultView({ result }: { result: StatementResult }) {
  const t = useT(messages);
  const total = result.distribution.reduce((sum, count) => sum + count, 0);
  const parts = result.distribution
    .map((people, index) => (people > 0 ? t("distributionPart", { people, value: index + 1 }) : null))
    .filter(Boolean)
    .join(", ");
  return (
    <DistributionBar
      distribution={result.distribution}
      description={t("distribution", { count: total, total, parts })}
    />
  );
}

function StatementsSection({ detail }: { detail: DimensionDetail }) {
  const t = useT(messages);
  const localized = useLocalized();
  const format = useFormatter();
  const known = detail.round.respondents >= MIN_RESPONDENTS;
  return (
    <Section title={t("statements")} description={known ? t("statementsText") : undefined}>
      {known ? <DistributionLegend from={t("scaleFrom")} to={t("scaleTo")} className="flex-wrap" /> : null}
      <ol className={known ? "mt-2 divide-y" : "-mt-2 divide-y"}>
        {detail.statements.map(({ id, text, result, previous, disagreement, mine }) => (
          <li key={id} className="grid gap-3 py-5 last:pb-0">
            <div className="flex items-start justify-between gap-6">
              <p className="max-w-prose text-sm text-pretty">{localized(text)}</p>
              {result ? (
                <p className="shrink-0 text-xl leading-tight font-semibold tabular-nums">
                  <span className="sr-only">{t("score")}: </span>
                  {format.score(result.average)}
                </p>
              ) : null}
            </div>
            {result ? <StatementResultView result={result} /> : null}
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-xs empty:hidden">
              {disagreement ? (
                <Badge variant="outline" title={t("disagreementHint")} className="text-foreground">
                  <MessagesSquare aria-hidden />
                  {t("disagreement")}
                </Badge>
              ) : null}
              {previous !== null ? <span>{t("previous", { score: format.score(previous) })}</span> : null}
              {result && result.unsure > 0 ? <span>{t("unsure", { count: result.unsure })}</span> : null}
              {mine !== undefined ? (
                <span title={t("onlyYou")}>
                  {mine === null ? t("mineUnsure") : t("mine", { value: mine })}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function RoundSelect({ detail }: { detail: DimensionDetail }) {
  const t = useT(messages);
  const format = useFormatter();
  const navigate = useNavigate();
  const rounds = useQuery(resultsQuery).data?.rounds ?? [];
  if (rounds.length < 2) return null;
  const latest = rounds.at(-1)!;
  return (
    <NativeSelect
      aria-label={t("roundLabel")}
      value={detail.round.id}
      onChange={(event) =>
        void navigate({
          to: `/results/${detail.dimension}`,
          search: event.target.value === latest.id ? {} : { round: event.target.value },
          replace: true,
          resetScroll: false,
        })
      }
    >
      {[...rounds].reverse().map((round) => (
        <NativeSelectOption key={round.id} value={round.id}>
          {t("roundOption", { number: round.number, date: format.date(round.closedAt) })}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function DimensionView({ detail }: { detail: DimensionDetail }) {
  const t = useT(messages);
  const locale = useLocale();
  const focus = useQuery(resultsQuery).data?.focus ?? [];
  const name = DIMENSION_LABELS[detail.dimension][locale];
  return (
    <AppPage
      title={name}
      heading={
        <span className="flex flex-wrap items-center gap-3">
          {name}
          {focus.includes(detail.dimension) ? <FocusBadge /> : null}
        </span>
      }
      description={DIMENSION_QUESTIONS[detail.dimension][locale]}
      parents={[{ label: t("title"), href: "/results" }]}
      actions={<RoundSelect detail={detail} />}
    >
      {detail.round.respondents < MIN_RESPONDENTS ? <FewRespondentsNotice /> : null}
      <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
        <ScoreSummary detail={detail} />
        {detail.history.length > 1 ? <TrendSection detail={detail} /> : null}
      </div>
      <StatementsSection detail={detail} />
      {detail.suggestions.length > 0 ? (
        <section className="grid gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-lg font-semibold">{t("suggestions")}</h2>
            <TextLink
              to="/experiments"
              search={{ dimension: detail.dimension }}
              className="inline-flex items-center gap-1 text-sm"
            >
              {t("allExperiments", { dimension: name })}
              <ArrowRight className="size-4" aria-hidden />
            </TextLink>
          </div>
          <ExperimentGrid experiments={detail.suggestions} hideDimension />
        </section>
      ) : null}
    </AppPage>
  );
}

export function DimensionPage() {
  const { dimension } = dimensionRoute.useParams();
  const { round } = dimensionRoute.useSearch();
  const query = useQuery(dimensionQuery(dimension, round));
  return <QueryView query={query}>{(detail) => <DimensionView detail={detail} />}</QueryView>;
}
