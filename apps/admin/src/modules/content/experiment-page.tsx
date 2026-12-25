import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { experimentSchema, type AdminExperiment, type ExperimentInput } from "@membership/shared/api/admin";
import { EFFORTS } from "@membership/shared/api/member";
import { DIMENSION_LABELS, DIMENSIONS, type LocalizedText } from "@membership/shared/dimensions";
import { useErrorMessage } from "@membership/client/errors";
import { useLocalized, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Spinner } from "@meldgrove/ui/spinner";
import { EmptyState } from "@meldgrove/ui/states";
import { Switch } from "@meldgrove/ui/switch";
import { FormError, SelectField, TextField } from "@/components/form-fields";
import { Loaded } from "@/components/load-error";
import { Section } from "@/components/section";
import { useFormErrors } from "@/lib/form";
import { moved } from "@/lib/reorder";
import { common } from "@/lib/texts";
import { experimentsQuery, useDeleteExperiment, useSaveExperiment } from "./api";
import { LocalizedField } from "./localized-field";
import { experimentMessages as messages } from "./messages";

const MAX_STEPS = 15;
const blank = (): LocalizedText => ({ de: "", en: "" });

/** The form: steps carry a key of their own, so React keeps each field while they move. */
type Draft = Omit<ExperimentInput, "steps" | "weeks"> & {
  weeks: string;
  steps: { key: number; text: LocalizedText }[];
};
const toDraft = (experiment?: AdminExperiment): Draft => ({
  dimension: experiment?.dimension ?? "direction",
  title: experiment?.title ?? blank(),
  summary: experiment?.summary ?? blank(),
  goal: experiment?.goal ?? blank(),
  success: experiment?.success ?? blank(),
  effort: experiment?.effort ?? "small",
  weeks: String(experiment?.weeks ?? 4),
  published: experiment?.published ?? false,
  steps: (experiment?.steps ?? [blank()]).map((text, key) => ({ key, text })),
});

function StepsEditor(props: {
  steps: Draft["steps"];
  onChange: (steps: Draft["steps"]) => void;
  errors: Record<string, string>;
}) {
  const { steps, onChange } = props;
  const t = useT(messages);
  const add = () =>
    onChange([...steps, { key: Math.max(-1, ...steps.map((step) => step.key)) + 1, text: blank() }]);
  return (
    <Section title={t("steps")} description={t("stepsHint")}>
      <ol className="grid gap-5">
        {steps.map((step, index) => {
          const number = index + 1;
          return (
            <li key={step.key} className="grid gap-1 border-b pb-5">
              <div className="flex items-center justify-between">
                <span aria-hidden="true" className="text-sm font-medium">
                  {t("step", { number })}
                </span>
                <span className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("stepUp", { number })}
                    disabled={index === 0}
                    onClick={() => onChange(moved(steps, index, -1))}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("stepDown", { number })}
                    disabled={index === steps.length - 1}
                    onClick={() => onChange(moved(steps, index, 1))}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("removeStep", { number })}
                    disabled={steps.length === 1}
                    onClick={() => onChange(steps.filter((entry) => entry.key !== step.key))}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </span>
              </div>
              <LocalizedField
                hideLabel
                label={t("step", { number })}
                name={`steps.${index}`}
                value={step.text}
                errors={props.errors}
                maxLength={600}
                onChange={(text) =>
                  onChange(steps.map((entry) => (entry.key === step.key ? { ...entry, text } : entry)))
                }
              />
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-5"
        disabled={steps.length >= MAX_STEPS}
        onClick={add}
      >
        <Plus aria-hidden />
        {t("addStep")}
      </Button>
    </Section>
  );
}

function DeleteButton({ experiment, onDeleted }: { experiment: AdminExperiment; onDeleted: () => void }) {
  const t = useT(messages);
  const localized = useLocalized();
  const errorMessage = useErrorMessage();
  const remove = useDeleteExperiment(experiment.id);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" className="text-destructive" onClick={() => setOpen(true)}>
        {t("delete")}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("deleteTitle")}
        description={t("deleteText", { title: localized(experiment.title) })}
        confirmLabel={t("delete")}
        destructive
        onConfirm={() =>
          remove.mutateAsync(undefined, {
            onSuccess: () => {
              toast.success(t("deleted"));
              onDeleted();
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </>
  );
}

function ExperimentForm({ experiment }: { experiment?: AdminExperiment }) {
  const t = useT(messages);
  const tc = useT(common);
  const localized = useLocalized();
  const navigate = useNavigate();
  const save = useSaveExperiment(experiment?.id);
  const errors = useFormErrors();
  const publishId = useId();
  const [draft, setDraft] = useState(() => toDraft(experiment));
  const [saved, setSaved] = useState(() => JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== saved;
  const set = (changes: Partial<Draft>) => setDraft({ ...draft, ...changes });
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => dirty && current.pathname !== next.pathname,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  const go = (to: string) => void navigate({ to, ignoreBlocker: true });

  const submit = () => {
    const input = errors.check(experimentSchema, {
      ...draft,
      weeks: Number(draft.weeks),
      steps: draft.steps.map((step) => step.text),
    });
    if (!input) {
      // The first field with a message may be far up the page.
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    save.mutate(input, {
      onSuccess: (result) => {
        setSaved(JSON.stringify(draft));
        toast.success(experiment ? tc("saved") : t("created"));
        if (!experiment) go(`/content/experiments/${result.id}`);
      },
      onError: (error) => errors.fail(error),
    });
  };

  const text = (key: "title" | "summary" | "goal" | "success") => ({
    name: key,
    value: draft[key],
    errors: errors.fields,
    onChange: (value: LocalizedText) => set({ [key]: value }),
  });

  return (
    <form
      noValidate
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!save.isPending) submit();
      }}
    >
      <PageHeader
        title={
          <span className="whitespace-normal">
            {experiment ? localized(experiment.title) : t("newTitle")}
          </span>
        }
        description={
          experiment
            ? experiment.uses > 0
              ? `${t("usedBy", { count: experiment.uses })}. ${t("changesApply")}`
              : t("notUsed")
            : t("newText")
        }
      />
      <Section title={t("basics")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField
            label={t("dimension")}
            value={draft.dimension}
            onChange={(dimension) => set({ dimension })}
            options={DIMENSIONS.map((key) => ({ value: key, label: localized(DIMENSION_LABELS[key]) }))}
          />
          <SelectField
            label={t("effort")}
            value={draft.effort}
            onChange={(effort) => set({ effort })}
            options={EFFORTS.map((effort) => ({ value: effort, label: t(effort) }))}
          />
          <TextField
            label={t("weeks")}
            type="number"
            min={1}
            max={26}
            inputMode="numeric"
            value={draft.weeks}
            error={errors.fields.weeks}
            onChange={(event) => set({ weeks: event.target.value })}
          />
        </div>
      </Section>
      <Section title={t("texts")}>
        <div className="grid gap-6">
          <LocalizedField label={t("titleField")} singleLine maxLength={150} {...text("title")} />
          <LocalizedField label={t("summary")} hint={t("summaryHint")} maxLength={400} {...text("summary")} />
          <LocalizedField label={t("goal")} hint={t("goalHint")} maxLength={600} {...text("goal")} />
          <LocalizedField label={t("success")} maxLength={600} {...text("success")} />
        </div>
      </Section>
      <StepsEditor steps={draft.steps} errors={errors.fields} onChange={(steps) => set({ steps })} />
      <FormError message={errors.form} />
      <div className="bg-background/95 sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-6 border-t px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        <label htmlFor={publishId} className="flex items-center gap-3 text-sm">
          <Switch
            id={publishId}
            checked={draft.published}
            onCheckedChange={(published) => set({ published })}
          />
          <span>
            <span className="block font-medium">{t("publish")}</span>
            <span className="text-muted-foreground block text-xs max-sm:hidden">{t("publishHint")}</span>
          </span>
        </label>
        <div className="flex items-center gap-3">
          {dirty ? <span className="text-muted-foreground text-xs max-sm:hidden">{t("unsaved")}</span> : null}
          <Button type="submit" disabled={save.isPending || (Boolean(experiment) && !dirty)}>
            {save.isPending ? <Spinner /> : null}
            {tc("save")}
          </Button>
        </div>
      </div>
      {experiment && experiment.uses === 0 ? (
        <div>
          <DeleteButton experiment={experiment} onDeleted={() => go("/content/experiments")} />
        </div>
      ) : null}
      <ConfirmDialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => !open && blocker.reset?.()}
        title={t("leaveTitle")}
        description={t("leaveText")}
        confirmLabel={t("leave")}
        destructive
        onConfirm={() => blocker.proceed?.()}
      />
    </form>
  );
}

/** A new experiment without `id`. */
export function ExperimentPage({ id }: { id?: string }) {
  const t = useT(messages);
  const experiments = useQuery({ ...experimentsQuery, enabled: id !== undefined });
  return (
    <Page className="max-w-5xl">
      {id === undefined ? (
        <ExperimentForm />
      ) : (
        <Loaded query={experiments}>
          {({ experiments: list }) => {
            const experiment = list.find((entry) => entry.id === id);
            return experiment ? (
              <ExperimentForm experiment={experiment} />
            ) : (
              <EmptyState
                title={t("missing")}
                description={t("missingText")}
                action={
                  <Button variant="outline" asChild>
                    <Link to="/content/experiments">{t("back")}</Link>
                  </Button>
                }
              />
            );
          }}
        </Loaded>
      )}
    </Page>
  );
}
