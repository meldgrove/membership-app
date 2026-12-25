import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { DIMENSION_LABELS, DIMENSIONS, type Dimension } from "@membership/shared/dimensions";
import type { Results } from "@membership/shared/api/member";
import { MAX_FOCUS } from "@membership/shared/scoring";
import { Button } from "@meldgrove/ui/button";
import { Checkbox } from "@meldgrove/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@meldgrove/ui/dialog";
import { FieldError } from "@meldgrove/ui/field";
import { Spinner } from "@meldgrove/ui/spinner";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useLocale, useT } from "@membership/client/i18n";
import { useMay, useOrganization } from "@/app/me";
import { Section, TextLink } from "@/components/parts";
import { common } from "@/lib/common";
import { useSetFocus } from "./api";
import { messages } from "./messages";

function FocusDialog({ results, onClose }: { results: Results; onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const locale = useLocale();
  const format = useFormatter();
  const message = useErrorMessage();
  const save = useSetFocus();
  const [chosen, setChosen] = useState<Dimension[]>(results.focus);
  const full = chosen.length >= MAX_FOCUS;
  const scores = results.rounds.at(-1)?.scores;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("focusDialog")}</DialogTitle>
          <DialogDescription>{t("focusDialogText")}</DialogDescription>
        </DialogHeader>
        <fieldset>
          <legend className="sr-only">{t("focusDialog")}</legend>
          <div className="divide-y rounded-lg border">
            {DIMENSIONS.map((dimension) => {
              const checked = chosen.includes(dimension);
              return (
                <label
                  key={dimension}
                  className="hover:bg-muted/50 has-[:disabled]:text-muted-foreground flex items-center gap-3 px-4 py-2.5 text-sm"
                >
                  <Checkbox
                    checked={checked}
                    disabled={full && !checked}
                    onCheckedChange={(on) =>
                      setChosen(on ? [...chosen, dimension] : chosen.filter((item) => item !== dimension))
                    }
                  />
                  <span className="flex-1">{DIMENSION_LABELS[dimension][locale]}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {format.score(scores?.[dimension])}
                  </span>
                </label>
              );
            })}
          </div>
          <p role="status" className="text-muted-foreground mt-2 min-h-5 text-sm">
            {full ? t("focusLimit") : null}
          </p>
          <FieldError>{save.isError ? message(save.error) : null}</FieldError>
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button
            disabled={save.isPending}
            onClick={() =>
              save.mutate(chosen, {
                onSuccess: () => {
                  toast.success(t("focusSaved"));
                  onClose();
                },
              })
            }
          >
            {save.isPending ? <Spinner /> : null}
            {t("focusSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the organization wants to improve; a lead chooses it. */
export function FocusSection({ results }: { results: Results }) {
  const t = useT(messages);
  const locale = useLocale();
  const format = useFormatter();
  const may = useMay();
  const { role } = useOrganization();
  const [open, setOpen] = useState(false);
  const scores = results.rounds.at(-1)?.scores;
  const { focus } = results;

  return (
    <Section title={t("focusTitle")} description={t("focusText")}>
      <div className="grid gap-4">
        {focus.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {focus.map((dimension) => (
              <li key={dimension} className="flex items-center justify-between gap-3 px-4 py-3">
                <TextLink to={`/results/${dimension}`} className="text-sm font-medium">
                  {DIMENSION_LABELS[dimension][locale]}
                </TextLink>
                <span className="text-base font-semibold tabular-nums">
                  {format.score(scores?.[dimension])}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            {t(role === "lead" ? "focusNone" : "focusNoneMember")}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {may.lead ? (
            <Button variant={focus.length > 0 ? "outline" : "default"} onClick={() => setOpen(true)}>
              {t(focus.length > 0 ? "focusChange" : "focusChoose")}
            </Button>
          ) : null}
          {focus.length > 0 ? (
            <TextLink to="/experiments" className="inline-flex items-center gap-1 text-sm">
              {t("findExperiment")}
              <ArrowRight className="size-4" aria-hidden />
            </TextLink>
          ) : null}
        </div>
      </div>
      {open ? <FocusDialog results={results} onClose={() => setOpen(false)} /> : null}
    </Section>
  );
}
