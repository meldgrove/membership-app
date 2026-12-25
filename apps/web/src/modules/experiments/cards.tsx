import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarDays, ChevronRight, Gauge, Users } from "lucide-react";
import { DIMENSION_LABELS } from "@membership/shared/dimensions";
import type { ExperimentCard, Run, RunOutcome, RunStatus } from "@membership/shared/api/member";
import { Badge } from "@meldgrove/ui/badge";
import { Card } from "@meldgrove/ui/card";
import { cn } from "@meldgrove/ui/utils";
import { useFormatter } from "@membership/client/format";
import { useLocale, useLocalized, useT } from "@membership/client/i18n";
import { common, labels } from "@/lib/common";
import { messages } from "./messages";

/** Today in the browser, as the API writes dates. */
const today = () => new Date().toLocaleDateString("sv-SE");

export function RunBadge({ run }: { run: { status: RunStatus; outcome: RunOutcome | null } }) {
  const t = useT(labels);
  if (run.status === "running")
    return (
      <Badge variant="outline">
        <span className="size-1.5 rounded-full bg-(--series-now)" aria-hidden />
        {t("running")}
      </Badge>
    );
  return (
    <Badge variant="secondary">
      {run.status === "done" && run.outcome ? t(`outcome_${run.outcome}`) : t("stopped")}
    </Badge>
  );
}

/** Effort, duration and how it went elsewhere. */
function Facts({ experiment }: { experiment: ExperimentCard }) {
  const t = useT(messages);
  const tl = useT(labels);
  const { outcomes } = experiment;
  const total = outcomes ? outcomes.worked + outcomes.partly + outcomes.not : 0;
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 text-xs [&_svg]:size-3.5 [&_svg]:shrink-0 [&>li]:flex [&>li]:items-center [&>li]:gap-1.5">
      <li>
        <Gauge aria-hidden />
        {tl(`effort_${experiment.effort}`)}
      </li>
      <li>
        <CalendarDays aria-hidden />
        {t("weeks", { count: experiment.weeks })}
      </li>
      {outcomes && total > 0 ? (
        <li>
          <Users aria-hidden />
          {t("worked", { worked: outcomes.worked, count: total })}
        </li>
      ) : null}
    </ul>
  );
}

/** The whole card is the link; its title names it. */
function ExperimentTile(props: { experiment: ExperimentCard; reason?: ReactNode; hideDimension?: boolean }) {
  const locale = useLocale();
  const localized = useLocalized();
  const { experiment, reason } = props;
  return (
    <Card className="has-focus-visible:border-ring has-focus-visible:ring-ring/50 hover:border-foreground/25 relative h-full gap-3 px-5 py-5 transition-colors has-focus-visible:ring-[3px]">
      {props.hideDimension && !experiment.run ? null : (
        <div className="flex min-h-5.5 items-center justify-between gap-3 text-xs">
          <span className="text-muted-foreground">
            {props.hideDimension ? null : DIMENSION_LABELS[experiment.dimension][locale]}
          </span>
          {experiment.run ? <RunBadge run={experiment.run} /> : null}
        </div>
      )}
      <h3 className="leading-snug font-semibold text-balance">
        <Link
          to={
            experiment.run?.status === "running"
              ? `/experiments/runs/${experiment.run.id}`
              : `/experiments/${experiment.id}`
          }
          className="outline-none after:absolute after:inset-0"
        >
          {localized(experiment.title)}
        </Link>
      </h3>
      <p className="text-muted-foreground text-sm text-pretty">{localized(experiment.summary)}</p>
      <div className="mt-auto grid gap-3 pt-2">
        {reason ? <p className="text-sm font-medium text-pretty">{reason}</p> : null}
        <Facts experiment={experiment} />
      </div>
    </Card>
  );
}

export function ExperimentGrid(props: {
  experiments: ExperimentCard[];
  reasons?: Record<string, ReactNode>;
  hideDimension?: boolean;
}) {
  return (
    <ul className={cn("grid gap-4 sm:grid-cols-2", props.reasons && "lg:grid-cols-3")}>
      {props.experiments.map((experiment) => (
        <li key={experiment.id}>
          <ExperimentTile
            experiment={experiment}
            reason={props.reasons?.[experiment.id]}
            hideDimension={props.hideDimension}
          />
        </li>
      ))}
    </ul>
  );
}

/** When the next look at a run is due. */
export function useCheckInDue() {
  const t = useT(messages);
  const format = useFormatter();
  return (date: string) => {
    if (date < today()) return t("due", { date: format.date(date) });
    return date === today() ? t("dueToday") : t("next", { date: format.date(date) });
  };
}

export function RunRows({ runs }: { runs: Run[] }) {
  const t = useT(messages);
  const tc = useT(common);
  const tl = useT(labels);
  const format = useFormatter();
  const localized = useLocalized();
  const due = useCheckInDue();
  return (
    <ul className="divide-y rounded-lg border">
      {runs.map((run) => (
        <li
          key={run.id}
          className="hover:bg-muted/50 has-focus-visible:ring-ring/50 relative flex items-center gap-4 px-4 py-3.5 transition-colors first:rounded-t-lg last:rounded-b-lg has-focus-visible:ring-[3px]"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <Link
              to={`/experiments/runs/${run.id}`}
              className="text-sm font-medium outline-none after:absolute after:inset-0"
            >
              {localized(run.experiment.title)}
            </Link>
            <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
              <span>{t("owner", { name: run.owner?.name ?? tc("formerPerson") })}</span>
              {run.nextCheckInOn ? (
                <span className={run.nextCheckInOn <= today() ? "text-foreground font-medium" : undefined}>
                  {due(run.nextCheckInOn)}
                </span>
              ) : run.finishedAt ? (
                <span>{t("ended", { date: format.date(run.finishedAt) })}</span>
              ) : null}
            </p>
          </div>
          {run.status !== "running" ? (
            <RunBadge run={run} />
          ) : run.lastCheckIn ? (
            <Badge variant="outline" className="hidden sm:inline-flex">
              {tl(`state_${run.lastCheckIn.state}`)}
            </Badge>
          ) : null}
          <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
        </li>
      ))}
    </ul>
  );
}
