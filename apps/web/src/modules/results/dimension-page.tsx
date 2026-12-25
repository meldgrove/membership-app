import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { DIMENSION_LABELS, DIMENSION_QUESTIONS } from "@membership/shared/dimensions";
import type { DimensionDetail } from "@membership/shared/api/member";
import type { Answer } from "@membership/shared/scoring";
import { NativeSelect, NativeSelectOption } from "@meldgrove/ui/native-select";
import { ScoreTrend } from "@membership/client/charts";
import { useFormatter } from "@membership/client/format";
import { useLocale, useLocalized, useT } from "@membership/client/i18n";
import { AppPage } from "@/app/page";
import { QueryView, Section, TextLink } from "@/components/parts";
import { AnswerText, Change, FocusBadge } from "@/components/scores";
import { common, labels } from "@/lib/common";
import { ExperimentGrid } from "@/modules/experiments/cards";
import { dimensionQuery, resultsQuery } from "./api";
import { messages } from "./messages";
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
              <dt>{fact.label}</dt>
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

function StatementsSection({ detail }: { detail: DimensionDetail }) {
  const t = useT(messages);
  const tl = useT(labels);
  const localized = useLocalized();
  const short = (answer: Answer) =>
    typeof answer === "number" ? String(answer) : tl(answer === null ? "unsure" : "not_applicable");
  return (
    <Section title={t("statements")} description={t("statementsText")}>
      <ol className="divide-y">
        {detail.statements.map(({ id, text, answer, previous }) => (
          <li key={id} className="grid gap-1.5 py-4 text-sm first:pt-0 last:pb-0">
            <p className="max-w-prose text-pretty">{localized(text)}</p>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <AnswerText answer={answer} />
              {previous !== undefined ? (
                <p className="text-muted-foreground text-xs">{t("previous", { answer: short(previous) })}</p>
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
