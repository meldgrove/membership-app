import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Info, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { statementSchema, type AdminStatement } from "@membership/shared/api/admin";
import {
  DIMENSION_LABELS,
  DIMENSION_QUESTIONS,
  DIMENSIONS,
  type Dimension,
} from "@membership/shared/dimensions";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useLocale, useLocalized, useT } from "@membership/client/i18n";
import { Alert, AlertDescription } from "@meldgrove/ui/alert";
import { Button } from "@meldgrove/ui/button";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Switch } from "@meldgrove/ui/switch";
import { cn } from "@meldgrove/ui/utils";
import { FormDialog } from "@/components/form-dialog";
import { SelectField } from "@/components/form-fields";
import { Loaded } from "@/components/load-error";
import { Section, SectionEmpty } from "@/components/section";
import { useFormErrors } from "@/lib/form";
import { moved } from "@/lib/reorder";
import { common } from "@/lib/texts";
import {
  inDimension,
  statementsQuery,
  useDeleteStatement,
  useOrderStatements,
  useSaveStatement,
} from "./api";
import { LocalizedField } from "./localized-field";

const messages = defineMessages({
  de: {
    title: "Aussagen",
    description: "Der Fragebogen: Zu jeder Aussage sagen Mitglieder, wie sehr sie zutrifft.",
    rounds:
      "Änderungen gelten ab der nächsten Runde. Laufende und beendete Runden behalten die Texte, mit denen sie gestartet sind.",
    add: "Aussage hinzufügen",
    addTo: "Aussage hinzufügen: {dimension}",
    edit: "Aussage bearbeiten",
    text: "Aussage",
    textHint: "Kurz und in der Wir-Form, so dass man klar zustimmen oder ablehnen kann.",
    dimension: "Bereich",
    activeCount: "{count} aktiv",
    active: "In neuen Runden stellen",
    up: "Nach oben",
    down: "Nach unten",
    none: "Noch keine Aussage",
    noneText: "Ohne Aussagen bekommt dieser Bereich keine Ergebnisse.",
    uses: "In {count} Runden gestellt",
    uses_one: "In 1 Runde gestellt",
    unused: "Noch nie gestellt",
    nowOn: "Wird ab der nächsten Runde gestellt",
    nowOff: "Wird ab der nächsten Runde nicht mehr gestellt",
    deleteTitle: "Diese Aussage löschen?",
    deleteText: "Löscht „{text}“ in beiden Sprachen. Das lässt sich nicht rückgängig machen.",
    deleted: "Aussage gelöscht",
  },
  en: {
    title: "Statements",
    description: "The questionnaire: members say how much each statement applies.",
    rounds: "Changes apply from the next round on. Running and past rounds keep the texts they started with.",
    add: "Add statement",
    addTo: "Add statement: {dimension}",
    edit: "Edit statement",
    text: "Statement",
    textHint: "Short and starting with “we”, so that people can clearly agree or disagree.",
    dimension: "Area",
    activeCount: "{count} active",
    active: "Ask in new rounds",
    up: "Move up",
    down: "Move down",
    none: "No statement yet",
    noneText: "Without statements this area gets no results.",
    uses: "Asked in {count} rounds",
    uses_one: "Asked in 1 round",
    unused: "Never asked yet",
    nowOn: "Will be asked from the next round on",
    nowOff: "Will not be asked from the next round on",
    deleteTitle: "Delete this statement?",
    deleteText: "Deletes “{text}” in both languages. This cannot be undone.",
    deleted: "Statement deleted",
  },
});

function StatementDialog(props: { statement?: AdminStatement; dimension: Dimension; onClose: () => void }) {
  const { statement } = props;
  const t = useT(messages);
  const tc = useT(common);
  const localized = useLocalized();
  const save = useSaveStatement(statement?.id);
  const errors = useFormErrors();
  const [text, setText] = useState(statement?.text ?? { de: "", en: "" });
  const [dimension, setDimension] = useState(props.dimension);
  const submit = () => {
    const input = errors.check(statementSchema, { dimension, text, active: statement?.active ?? true });
    if (!input) return;
    save.mutate(input, {
      onSuccess: () => {
        toast.success(tc("saved"));
        props.onClose();
      },
      onError: (error) => errors.fail(error),
    });
  };
  return (
    <FormDialog
      wide
      title={t(statement ? "edit" : "add")}
      description={t("rounds")}
      submitLabel={statement ? tc("save") : t("add")}
      pending={save.isPending}
      error={errors.form}
      onSubmit={submit}
      onClose={props.onClose}
    >
      <SelectField
        label={t("dimension")}
        value={dimension}
        onChange={setDimension}
        options={DIMENSIONS.map((key) => ({ value: key, label: localized(DIMENSION_LABELS[key]) }))}
      />
      <LocalizedField
        label={t("text")}
        hint={t("textHint")}
        name="text"
        value={text}
        onChange={setText}
        errors={errors.fields}
        maxLength={300}
      />
    </FormDialog>
  );
}

function StatementRow(props: {
  statement: AdminStatement;
  first: boolean;
  last: boolean;
  onMove: (by: -1 | 1) => void;
  onEdit: () => void;
}) {
  const { statement } = props;
  const t = useT(messages);
  const tc = useT(common);
  const errorMessage = useErrorMessage();
  const locale = useLocale();
  const other = locale === "de" ? "en" : "de";
  const save = useSaveStatement(statement.id);
  const remove = useDeleteStatement(statement.id);
  const [deleting, setDeleting] = useState(false);
  const active = save.isPending ? (save.variables.active ?? statement.active) : statement.active;
  const toggle = (next: boolean) =>
    save.mutate(
      { dimension: statement.dimension, text: statement.text, active: next },
      {
        onSuccess: () => toast.success(t(next ? "nowOn" : "nowOff")),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <li className="flex flex-col gap-2 border-b px-4 py-3 text-sm last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
      <div className={cn("min-w-0 flex-1 space-y-0.5", !active && "opacity-60")}>
        <p className="font-medium wrap-break-word">{statement.text[locale]}</p>
        <p lang={other} className="text-muted-foreground wrap-break-word">
          {statement.text[other]}
        </p>
        <p className="text-muted-foreground text-xs">
          {statement.uses > 0 ? t("uses", { count: statement.uses }) : t("unused")}
          {statement.uses === 0 ? (
            <>
              {" · "}
              <button
                type="button"
                className="hover:text-destructive underline underline-offset-4"
                onClick={() => setDeleting(true)}
              >
                {tc("delete")}
              </button>
            </>
          ) : null}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Switch checked={active} onCheckedChange={toggle} aria-label={t("active")} title={t("active")} />
        <span className="w-2 max-sm:flex-1" />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("up")}
          title={t("up")}
          disabled={props.first}
          onClick={() => props.onMove(-1)}
        >
          <ArrowUp aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("down")}
          title={t("down")}
          disabled={props.last}
          onClick={() => props.onMove(1)}
        >
          <ArrowDown aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("edit")}
          title={tc("edit")}
          onClick={props.onEdit}
        >
          <Pencil aria-hidden />
        </Button>
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("deleteTitle")}
        description={t("deleteText", { text: statement.text[locale] })}
        confirmLabel={tc("delete")}
        destructive
        onConfirm={() =>
          remove.mutateAsync(undefined, {
            onSuccess: () => toast.success(t("deleted")),
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </li>
  );
}

function DimensionSection(props: { dimension: Dimension; statements: AdminStatement[] }) {
  const { dimension, statements } = props;
  const t = useT(messages);
  const localized = useLocalized();
  const errorMessage = useErrorMessage();
  const order = useOrderStatements(dimension);
  const [dialog, setDialog] = useState<{ statement?: AdminStatement } | null>(null);
  const name = localized(DIMENSION_LABELS[dimension]);
  const ids = statements.map((statement) => statement.id);
  return (
    <Section
      title={
        <>
          {name}{" "}
          <span className="text-muted-foreground text-sm font-normal">
            {t("activeCount", { count: statements.filter((statement) => statement.active).length })}
          </span>
        </>
      }
      description={localized(DIMENSION_QUESTIONS[dimension])}
      action={
        <Button
          variant="outline"
          size="sm"
          aria-label={t("addTo", { dimension: name })}
          onClick={() => setDialog({})}
        >
          <Plus aria-hidden />
          <span className="max-sm:sr-only">{t("add")}</span>
        </Button>
      }
      flush
    >
      {statements.length > 0 ? (
        <ul>
          {statements.map((statement, index) => (
            <StatementRow
              key={statement.id}
              statement={statement}
              first={index === 0}
              last={index === statements.length - 1}
              onEdit={() => setDialog({ statement })}
              onMove={(by) =>
                order.mutate(moved(ids, index, by), {
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            />
          ))}
        </ul>
      ) : (
        <SectionEmpty title={t("none")}>{t("noneText")}</SectionEmpty>
      )}
      {dialog ? (
        <StatementDialog statement={dialog.statement} dimension={dimension} onClose={() => setDialog(null)} />
      ) : null}
    </Section>
  );
}

export function StatementsPage() {
  const t = useT(messages);
  const statements = useQuery(statementsQuery);
  return (
    <Page className="max-w-5xl">
      <PageHeader title={t("title")} description={t("description")} />
      <Alert>
        <Info aria-hidden />
        <AlertDescription>{t("rounds")}</AlertDescription>
      </Alert>
      <Loaded query={statements}>
        {(list) => (
          <>
            {DIMENSIONS.map((dimension) => (
              <DimensionSection
                key={dimension}
                dimension={dimension}
                statements={inDimension(list, dimension)}
              />
            ))}
          </>
        )}
      </Loaded>
    </Page>
  );
}
