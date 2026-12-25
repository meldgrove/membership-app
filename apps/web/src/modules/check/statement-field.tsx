import { useId } from "react";
import type { Statement } from "@membership/shared/api/member";
import { ANSWER_VALUES, type Answer } from "@membership/shared/scoring";
import { cn } from "@meldgrove/ui/utils";
import { useLocalized, useT } from "@membership/client/i18n";
import { labels } from "@/lib/common";

const option = [
  "relative flex h-12 cursor-pointer items-center justify-center rounded-lg border text-sm font-medium tabular-nums transition-colors select-none",
  "hover:bg-accent has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground",
  "has-focus-visible:border-ring has-focus-visible:ring-ring/50 has-focus-visible:ring-[3px]",
].join(" ");

/** One statement with its scale: a group of radio buttons, two of them without a score. */
export function StatementField(props: {
  statement: Statement;
  /** Undefined: not answered yet. */
  answer: Answer | undefined;
  onAnswer: (value: Answer) => void;
}) {
  const t = useT(labels);
  const localized = useLocalized();
  const name = useId();
  const { answer, onAnswer, statement } = props;
  const radio = (value: Answer, label: string) => (
    <input
      type="radio"
      name={name}
      checked={answer === value}
      aria-label={label}
      onChange={() => onAnswer(value)}
      className="absolute inset-0 cursor-pointer opacity-0"
    />
  );
  return (
    <fieldset id={statement.id} tabIndex={-1} className="scroll-mt-20 outline-none">
      <legend className="mb-4 max-w-prose text-base leading-relaxed font-medium text-pretty">
        {localized(statement.text)}
      </legend>
      <div className="grid gap-3">
        <div>
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {ANSWER_VALUES.map((value) => (
              <label key={value} title={t(`scale${value}`)} className={option}>
                {radio(value, `${value}, ${t(`scale${value}`)}`)}
                {value}
              </label>
            ))}
          </div>
          <div aria-hidden="true" className="text-muted-foreground mt-1.5 flex justify-between text-xs">
            <span>{t("scale1")}</span>
            <span>{t("scale5")}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
          {([null, "not_applicable"] as const).map((value) => {
            const label = t(value ?? "unsure");
            return (
              <label key={label} className={cn(option, "h-11 px-2 text-center font-normal")}>
                {radio(value, label)}
                {label}
              </label>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}
