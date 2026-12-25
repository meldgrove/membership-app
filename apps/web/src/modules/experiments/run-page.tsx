import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Pencil } from "lucide-react";
import { toast } from "sonner";
import {
  CHECK_IN_STATES,
  RUN_OUTCOMES,
  type CheckInState,
  type RunDetail,
  type RunOutcome,
} from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { Checkbox } from "@meldgrove/ui/checkbox";
import { FieldError } from "@meldgrove/ui/field";
import { Spinner } from "@meldgrove/ui/spinner";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useLocalized, useT } from "@membership/client/i18n";
import { useMay } from "@/app/me";
import { AppPage } from "@/app/page";
import { FormDialog } from "@/components/form-dialog";
import { QueryView, Section, TextLink } from "@/components/parts";
import { common, labels, useErrorToast } from "@/lib/common";
import { focusField } from "@/lib/focus-field";
import { runQuery, useCheckIn, useFinishRun, useStepsDone, useUpdateRun } from "./api";
import { RunBadge, useCheckInDue } from "./cards";
import { ChoiceField, OwnerField, TextField } from "./fields";
import { messages } from "./messages";
import { runRoute } from "./routes";

function StepsSection({ run, editable }: { run: RunDetail; editable: boolean }) {
  const t = useT(messages);
  const localized = useLocalized();
  const showError = useErrorToast();
  const save = useStepsDone(run.id);
  const toggle = (index: number, done: boolean) =>
    save.mutate(
      done ? [...run.stepsDone, index].sort((a, b) => a - b) : run.stepsDone.filter((step) => step !== index),
      { onError: showError },
    );
  return (
    <Section
      title={t("steps")}
      description={t("stepsDone", { done: run.stepsDone.length, of: run.steps.length })}
    >
      <ul className="-my-2 divide-y text-sm">
        {run.steps.map((step, index) => {
          const done = run.stepsDone.includes(index);
          return (
            <li key={index}>
              <label className="flex items-start gap-3 py-3.5 leading-relaxed">
                <Checkbox
                  className="mt-1"
                  checked={done}
                  disabled={!editable}
                  onCheckedChange={(checked) => toggle(index, checked === true)}
                />
                <span
                  className={
                    done ? "text-muted-foreground max-w-prose text-pretty" : "max-w-prose text-pretty"
                  }
                >
                  {localized(step)}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function CheckInSection({ run }: { run: RunDetail }) {
  const t = useT(messages);
  const tl = useT(labels);
  const message = useErrorMessage();
  const save = useCheckIn(run.id);
  const [state, setState] = useState<CheckInState | null>(null);
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMissing(!state);
    if (!state) return focusField("state");
    save.mutate(
      { state, note: note.trim() || null },
      {
        onSuccess: () => {
          setState(null);
          setNote("");
          toast.success(t("checkInSaved"));
        },
      },
    );
  };

  return (
    <Section title={t("checkIn")} description={t("checkInText")}>
      <form noValidate onSubmit={submit} className="grid gap-5">
        <ChoiceField
          id="state"
          label={t("state")}
          options={CHECK_IN_STATES.map((value) => ({ value, label: tl(`state_${value}`) }))}
          value={state}
          onChange={(value) => {
            setState(value);
            setMissing(false);
          }}
          error={missing ? t("stateMissing") : null}
        />
        {state === "stuck" ? (
          <p role="status" className="text-sm">
            {t("stuckHint")}
          </p>
        ) : null}
        <TextField
          id="note"
          label={t("note")}
          placeholder={t("notePlaceholder")}
          hint={t("visible")}
          maxLength={2000}
          value={note}
          onChange={setNote}
        />
        <FieldError>{save.isError ? message(save.error) : null}</FieldError>
        <Button type="submit" className="w-full sm:w-fit" disabled={save.isPending}>
          {save.isPending ? <Spinner /> : null}
          {t("saveCheckIn")}
        </Button>
      </form>
    </Section>
  );
}

function TimelineSection({ run }: { run: RunDetail }) {
  const t = useT(messages);
  const tc = useT(common);
  const tl = useT(labels);
  const format = useFormatter();
  const newestFirst = [...run.checkIns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const dot = "bg-card absolute top-1.5 -left-[5px] size-[9px] rounded-full border-2";
  return (
    <Section title={t("timeline")}>
      <ol className="ml-1 border-l text-sm">
        {newestFirst.map((entry) => (
          <li key={entry.id} className="relative pb-6 pl-5">
            <span aria-hidden="true" className={`${dot} border-foreground`} />
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{tl(`state_${entry.state}`)}</span>
              <span className="text-muted-foreground text-xs">
                {entry.author?.name ?? tc("formerPerson")} ·{" "}
                <time dateTime={entry.createdAt} title={format.dateTime(entry.createdAt)}>
                  {format.relative(entry.createdAt)}
                </time>
              </span>
            </p>
            {entry.note ? (
              <p className="mt-1 max-w-prose break-words whitespace-pre-wrap">{entry.note}</p>
            ) : null}
          </li>
        ))}
        <li className="relative pl-5">
          <span aria-hidden="true" className={dot} />
          <span className="font-medium">{t("begun")}</span>{" "}
          <span className="text-muted-foreground text-xs">{format.date(run.startedOn)}</span>
        </li>
      </ol>
    </Section>
  );
}

function EditDialog({ run, onClose }: { run: RunDetail; onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const message = useErrorMessage();
  const save = useUpdateRun(run.id);
  const [ownerId, setOwnerId] = useState(run.owner?.id ?? "");
  const [goal, setGoal] = useState(run.goal ?? "");
  const [missing, setMissing] = useState(false);
  return (
    <FormDialog
      title={t("editTitle")}
      description={t("ownerHint")}
      submitLabel={tc("save")}
      pending={save.isPending}
      error={save.isError ? message(save.error) : null}
      onClose={onClose}
      onSubmit={() => {
        setMissing(!ownerId);
        if (!ownerId) focusField("owner");
        else
          save.mutate(
            { ownerId, goal: goal.trim() || null },
            {
              onSuccess: () => {
                toast.success(tc("saved"));
                onClose();
              },
            },
          );
      }}
    >
      <OwnerField value={ownerId} onChange={setOwnerId} error={missing ? t("ownerMissing") : null} />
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

function FinishDialog({ run, onClose }: { run: RunDetail; onClose: () => void }) {
  const t = useT(messages);
  const tl = useT(labels);
  const message = useErrorMessage();
  const finish = useFinishRun(run.id);
  const [outcome, setOutcome] = useState<RunOutcome | null>(null);
  const [learning, setLearning] = useState("");
  const [missing, setMissing] = useState(false);
  return (
    <FormDialog
      title={t("finish")}
      description={t("finishText")}
      submitLabel={t("finishSave")}
      pending={finish.isPending}
      error={finish.isError ? message(finish.error) : null}
      onClose={onClose}
      onSubmit={() => {
        setMissing(!outcome);
        if (!outcome) focusField("outcome");
        else
          finish.mutate(
            { status: "done", outcome, learning: learning.trim() || null },
            {
              onSuccess: () => {
                toast.success(t("finishDone"));
                onClose();
              },
            },
          );
      }}
    >
      <ChoiceField
        id="outcome"
        label={t("finishTitle")}
        options={RUN_OUTCOMES.map((value) => ({ value, label: tl(`outcome_${value}`) }))}
        value={outcome}
        onChange={(value) => {
          setOutcome(value);
          setMissing(false);
        }}
        error={missing ? t("outcomeMissing") : null}
      />
      <TextField
        id="learning"
        label={t("learning")}
        placeholder={t("learningPlaceholder")}
        hint={t("visible")}
        maxLength={2000}
        value={learning}
        onChange={setLearning}
      />
    </FormDialog>
  );
}

function StopDialog({ run, onClose }: { run: RunDetail; onClose: () => void }) {
  const t = useT(messages);
  const message = useErrorMessage();
  const finish = useFinishRun(run.id);
  const [learning, setLearning] = useState("");
  return (
    <FormDialog
      title={t("stopTitle")}
      description={t("stopText")}
      submitLabel={t("stopSave")}
      destructive
      pending={finish.isPending}
      error={finish.isError ? message(finish.error) : null}
      onClose={onClose}
      onSubmit={() =>
        finish.mutate(
          { status: "stopped", learning: learning.trim() || null },
          {
            onSuccess: () => {
              toast.success(t("stoppedDone"));
              onClose();
            },
          },
        )
      }
    >
      <TextField
        id="reason"
        label={t("stopReason")}
        hint={t("visible")}
        maxLength={2000}
        value={learning}
        onChange={setLearning}
      />
    </FormDialog>
  );
}

function DetailsSection({ run, onEdit }: { run: RunDetail; onEdit?: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  const localized = useLocalized();
  const facts = [
    { label: t("ownerShort"), value: run.owner?.name ?? tc("formerPerson") },
    { label: t("startedOn"), value: format.date(run.startedOn) },
    { label: t("nextCheckIn"), value: run.nextCheckInOn ? format.date(run.nextCheckInOn) : null },
  ].filter((fact) => fact.value);
  return (
    <Section
      title={t("details")}
      action={
        onEdit ? (
          <Button variant="ghost" size="sm" className="-my-1.5 -mr-2" onClick={onEdit}>
            <Pencil />
            {t("edit")}
          </Button>
        ) : null
      }
    >
      <div className="grid gap-5 text-sm">
        <dl className="space-y-3">
          {facts.map((fact) => (
            <div key={fact.label} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="min-w-0 text-right break-words">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {run.goal ? (
          <div className="space-y-1 border-t pt-5">
            <h3 className="font-medium">{t("ourGoal")}</h3>
            <p className="break-words whitespace-pre-wrap">{run.goal}</p>
          </div>
        ) : null}
        <div className="space-y-1 border-t pt-5">
          <h3 className="font-medium">{t("success")}</h3>
          <p className="text-pretty">{localized(run.success)}</p>
        </div>
        <TextLink to={`/experiments/${run.experiment.id}`} className="inline-flex items-center gap-1">
          {t("showExperiment")}
          <ArrowRight className="size-4" aria-hidden />
        </TextLink>
      </div>
    </Section>
  );
}

function RunView({ run }: { run: RunDetail }) {
  const t = useT(messages);
  const format = useFormatter();
  const localized = useLocalized();
  const due = useCheckInDue();
  const may = useMay();
  const [dialog, setDialog] = useState<"edit" | "finish" | "stop" | null>(null);
  const close = () => setDialog(null);
  const title = localized(run.experiment.title);
  const editable = may.change && run.status === "running";

  return (
    <AppPage
      title={title}
      heading={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {title}
          <RunBadge run={run} />
        </span>
      }
      description={
        run.finishedAt
          ? t("ended", { date: format.date(run.finishedAt) })
          : run.nextCheckInOn
            ? due(run.nextCheckInOn)
            : undefined
      }
      parents={[{ label: t("title"), href: "/experiments" }]}
      actions={
        editable ? (
          <>
            <Button variant="outline" onClick={() => setDialog("stop")}>
              {t("stop")}
            </Button>
            <Button onClick={() => setDialog("finish")}>{t("finish")}</Button>
          </>
        ) : null
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 gap-6">
          {run.learning ? (
            <Section title={t("learned")}>
              <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">
                {run.learning}
              </p>
            </Section>
          ) : null}
          {editable ? <CheckInSection run={run} /> : null}
          <StepsSection run={run} editable={editable} />
          <TimelineSection run={run} />
        </div>
        <DetailsSection run={run} onEdit={editable ? () => setDialog("edit") : undefined} />
      </div>
      {dialog === "edit" ? <EditDialog run={run} onClose={close} /> : null}
      {dialog === "finish" ? <FinishDialog run={run} onClose={close} /> : null}
      {dialog === "stop" ? <StopDialog run={run} onClose={close} /> : null}
    </AppPage>
  );
}

export function RunPage() {
  const { id } = runRoute.useParams();
  const query = useQuery(runQuery(id));
  return <QueryView query={query}>{(run) => <RunView run={run} />}</QueryView>;
}
