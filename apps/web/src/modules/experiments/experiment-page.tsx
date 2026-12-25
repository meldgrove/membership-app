import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { DIMENSION_LABELS } from "@membership/shared/dimensions";
import { RUN_OUTCOMES, type Experiment } from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { useErrorMessage } from "@membership/client/errors";
import { useLocale, useLocalized, useT } from "@membership/client/i18n";
import { useMay, useMe } from "@/app/me";
import { AppPage } from "@/app/page";
import { FormDialog } from "@/components/form-dialog";
import { QueryView, Section, TextLink } from "@/components/parts";
import { labels } from "@/lib/common";
import { experimentQuery, useStartRun } from "./api";
import { RunBadge } from "./cards";
import { ChoiceField, OwnerField, TextField } from "./fields";
import { messages } from "./messages";
import { experimentRoute } from "./routes";

const RHYTHMS = ["7", "14", "28"] as const;
type Rhythm = (typeof RHYTHMS)[number];

function StartDialog({ experiment, onClose }: { experiment: Experiment; onClose: () => void }) {
  const t = useT(messages);
  const localized = useLocalized();
  const message = useErrorMessage();
  const navigate = useNavigate();
  const me = useMe();
  const start = useStartRun();
  const [ownerId, setOwnerId] = useState(me.id);
  const [rhythm, setRhythm] = useState<Rhythm>("14");
  const [goal, setGoal] = useState("");

  const submit = () =>
    start.mutate(
      {
        experimentId: experiment.id,
        ownerId,
        checkInEveryDays: Number(rhythm) as 7 | 14 | 28,
        goal: goal.trim() || null,
      },
      {
        onSuccess: (run) => {
          toast.success(t("started"));
          void navigate({ to: `/experiments/runs/${run.id}` });
        },
      },
    );

  return (
    <FormDialog
      title={localized(experiment.title)}
      description={t("startText")}
      submitLabel={t("start")}
      pending={start.isPending}
      error={start.isError ? message(start.error) : null}
      onSubmit={submit}
      onClose={onClose}
    >
      <OwnerField value={ownerId} onChange={setOwnerId} />
      <ChoiceField
        id="rhythm"
        label={t("rhythm")}
        options={RHYTHMS.map((value) => ({ value, label: t(`every${value}`) }))}
        value={rhythm}
        onChange={setRhythm}
      />
      <TextField
        id="goal"
        label={t("ownGoal")}
        hint={t("ownGoalHint")}
        maxLength={500}
        value={goal}
        onChange={setGoal}
      />
    </FormDialog>
  );
}

function Outcomes({ outcomes }: { outcomes: Experiment["outcomes"] }) {
  const t = useT(messages);
  const tl = useT(labels);
  if (!outcomes) return <p className="text-muted-foreground text-pretty">{t("elsewhereMissing")}</p>;
  return (
    <dl className="space-y-1.5">
      {RUN_OUTCOMES.map((outcome) => (
        <div key={outcome} className="flex justify-between gap-4">
          <dt>{tl(`outcome_${outcome}`)}</dt>
          <dd className="text-muted-foreground tabular-nums">
            {t("organizations", { count: outcomes[outcome] })}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ExperimentView({ experiment }: { experiment: Experiment }) {
  const t = useT(messages);
  const locale = useLocale();
  const localized = useLocalized();
  const may = useMay();
  const [starting, setStarting] = useState(false);
  const { run } = experiment;
  const running = run?.status === "running";
  const title = localized(experiment.title);

  return (
    <AppPage
      title={title}
      description={localized(experiment.summary)}
      parents={[{ label: t("title"), href: "/experiments" }]}
      actions={
        running ? (
          <Button asChild>
            <Link to={`/experiments/runs/${run.id}`}>{t("toRun")}</Link>
          </Button>
        ) : may.change ? (
          <Button onClick={() => setStarting(true)}>{t(run ? "again" : "start")}</Button>
        ) : null
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid gap-6">
          <Section title={t("goal")}>
            <p className="max-w-prose text-sm leading-relaxed text-pretty">{localized(experiment.goal)}</p>
          </Section>
          <Section title={t("steps")}>
            <ol className="space-y-4 text-sm leading-relaxed">
              {experiment.steps.map((step, index) => (
                <li key={index} className="flex gap-4">
                  <span
                    aria-hidden="true"
                    className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums"
                  >
                    {index + 1}
                  </span>
                  <p className="max-w-prose text-pretty">{localized(step)}</p>
                </li>
              ))}
            </ol>
          </Section>
          <Section title={t("success")}>
            <p className="max-w-prose text-sm leading-relaxed text-pretty">{localized(experiment.success)}</p>
          </Section>
        </div>
        <Section title={t("details")} className="max-lg:order-first">
          <div className="grid gap-5 text-sm">
            <dl className="space-y-3">
              {[
                [t("dimension"), DIMENSION_LABELS[experiment.dimension][locale]],
                [t("effort"), t(`effort_${experiment.effort}`)],
                [t("duration"), t("weeks", { count: experiment.weeks })],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right">{value}</dd>
                </div>
              ))}
              {run ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{t("yours")}</dt>
                  <dd>
                    <TextLink to={`/experiments/runs/${run.id}`}>
                      <RunBadge run={run} />
                    </TextLink>
                  </dd>
                </div>
              ) : null}
            </dl>
            <div className="space-y-3 border-t pt-5">
              <h3 className="font-medium">{t("elsewhere")}</h3>
              <Outcomes outcomes={experiment.outcomes} />
            </div>
          </div>
        </Section>
      </div>
      {starting ? <StartDialog experiment={experiment} onClose={() => setStarting(false)} /> : null}
    </AppPage>
  );
}

export function ExperimentPage() {
  const { id } = experimentRoute.useParams();
  const query = useQuery(experimentQuery(id));
  return <QueryView query={query}>{(experiment) => <ExperimentView experiment={experiment} />}</QueryView>;
}
