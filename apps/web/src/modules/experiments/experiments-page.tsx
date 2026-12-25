import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { DIMENSION_LABELS, DIMENSIONS } from "@membership/shared/dimensions";
import type { ExperimentCard, ExperimentList } from "@membership/shared/api/member";
import { EmptyState } from "@meldgrove/ui/states";
import { cn } from "@meldgrove/ui/utils";
import { useFormatter } from "@membership/client/format";
import { useLocale, useT } from "@membership/client/i18n";
import { AppPage } from "@/app/page";
import { QueryView } from "@/components/parts";
import { resultsQuery } from "@/modules/results/api";
import { experimentsQuery, runsQuery } from "./api";
import { ExperimentGrid, RunRows } from "./cards";
import { messages } from "./messages";
import { experimentsRoute } from "./routes";

const chip =
  "focus-visible:ring-ring/50 focus-visible:border-ring inline-flex h-8 items-center rounded-full border px-3 text-sm transition-colors outline-none focus-visible:ring-[3px]";

function Suggested({ experiments }: { experiments: ExperimentCard[] }) {
  const t = useT(messages);
  const locale = useLocale();
  const format = useFormatter();
  const results = useQuery(resultsQuery).data;
  const scores = results?.rounds.at(-1)?.scores;
  const reasons = Object.fromEntries(
    experiments.map(({ id, dimension }) => {
      const name = DIMENSION_LABELS[dimension][locale];
      if (results?.focus.includes(dimension)) return [id, t("reasonFocus", { dimension: name })];
      if (typeof scores?.[dimension] === "number")
        return [id, t("reasonWeak", { dimension: name, score: format.score(scores[dimension]) })];
      return [id, null];
    }),
  );
  return (
    <section className="grid gap-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{t("suggested")}</h2>
        <p className="text-muted-foreground text-sm">{t(scores ? "suggestedText" : "suggestedStart")}</p>
      </div>
      <ExperimentGrid experiments={experiments} reasons={reasons} />
    </section>
  );
}

function Catalog({ experiments }: { experiments: ExperimentCard[] }) {
  const t = useT(messages);
  const locale = useLocale();
  const { dimension: chosen } = experimentsRoute.useSearch();
  const groups = DIMENSIONS.filter((dimension) => !chosen || dimension === chosen).map((dimension) => ({
    dimension,
    experiments: experiments.filter((experiment) => experiment.dimension === dimension),
  }));
  const filter = (dimension: (typeof DIMENSIONS)[number] | undefined, label: string) => (
    <li key={label}>
      <Link
        to="/experiments"
        search={{ dimension }}
        resetScroll={false}
        aria-current={chosen === dimension ? "true" : undefined}
        className={cn(
          chip,
          chosen === dimension ? "bg-primary text-primary-foreground border-primary" : "hover:bg-accent",
        )}
      >
        {label}
      </Link>
    </li>
  );
  return (
    <section className="grid gap-6">
      <div className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("all")}</h2>
        <nav aria-label={t("filter")}>
          <ul className="flex flex-wrap gap-2">
            {filter(undefined, t("everything"))}
            {DIMENSIONS.map((dimension) => filter(dimension, DIMENSION_LABELS[dimension][locale]))}
          </ul>
        </nav>
      </div>
      {groups.map((group) =>
        group.experiments.length > 0 ? (
          <section key={group.dimension} className="grid gap-3">
            {chosen ? null : (
              <h3 className="text-muted-foreground text-sm font-medium">
                {DIMENSION_LABELS[group.dimension][locale]}
              </h3>
            )}
            <ExperimentGrid experiments={group.experiments} hideDimension />
          </section>
        ) : chosen ? (
          <p key={group.dimension} className="text-muted-foreground text-sm">
            {t("none")}
          </p>
        ) : null,
      )}
    </section>
  );
}

function ExperimentsView({ list }: { list: ExperimentList }) {
  const t = useT(messages);
  const runs = useQuery(runsQuery).data?.runs ?? [];
  const running = runs.filter((run) => run.status === "running");
  const past = runs.filter((run) => run.status !== "running");
  const suggested = list.suggested.flatMap(
    (id) => list.experiments.find((experiment) => experiment.id === id) ?? [],
  );
  return (
    <AppPage title={t("title")} description={t("description")}>
      <div className="grid gap-10">
        {running.length > 0 ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("running")}</h2>
            <RunRows runs={running} />
          </section>
        ) : null}
        {suggested.length > 0 ? <Suggested experiments={suggested} /> : null}
        {list.experiments.length > 0 ? (
          <Catalog experiments={list.experiments} />
        ) : (
          <EmptyState icon={<FlaskConical />} title={t("emptyTitle")} description={t("emptyText")} />
        )}
        {past.length > 0 ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("past")}</h2>
            <RunRows runs={past} />
          </section>
        ) : null}
      </div>
    </AppPage>
  );
}

export function ExperimentsPage() {
  const query = useQuery(experimentsQuery);
  return <QueryView query={query}>{(list) => <ExperimentsView list={list} />}</QueryView>;
}
