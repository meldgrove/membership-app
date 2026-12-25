import { useId } from "react";
import { LOCALES, type LocalizedText } from "@membership/shared/dimensions";
import { useT } from "@membership/client/i18n";
import { FieldLegend, FieldSet } from "@meldgrove/ui/field";
import { Textarea } from "@meldgrove/ui/textarea";
import type { FieldErrors } from "@/lib/form";
import { common } from "@/lib/texts";

const LINE_BREAKS = /[\r\n]+/g;

/** One text in both languages, side by side; below each other on phones. */
export function LocalizedField(props: {
  label: string;
  hint?: string;
  value: LocalizedText;
  onChange: (value: LocalizedText) => void;
  /** The field's path in the form, e.g. "steps.0". */
  name: string;
  errors: FieldErrors;
  maxLength: number;
  /** Titles and statements are one line, even when they wrap. */
  singleLine?: boolean;
  hideLabel?: boolean;
}) {
  const t = useT(common);
  const id = useId();
  return (
    <FieldSet className="gap-0">
      <FieldLegend variant="label" className={props.hideLabel ? "sr-only" : "mb-1.5"}>
        {props.label}
      </FieldLegend>
      {props.hint ? <p className="text-muted-foreground -mt-1 mb-2 text-sm">{props.hint}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {LOCALES.map((locale) => {
          const error = props.errors[`${props.name}.${locale}`];
          const field = `${id}-${locale}`;
          return (
            <div key={locale} className="grid content-start gap-1">
              <label htmlFor={field} className="text-muted-foreground text-xs">
                {t(locale === "de" ? "german" : "english")}
              </label>
              <Textarea
                id={field}
                lang={locale}
                rows={props.singleLine ? 1 : 3}
                className={props.singleLine ? "min-h-9" : "min-h-20"}
                maxLength={props.maxLength}
                value={props.value[locale]}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${field}-error` : undefined}
                onKeyDown={(event) => props.singleLine && event.key === "Enter" && event.preventDefault()}
                onChange={(event) =>
                  props.onChange({
                    ...props.value,
                    [locale]: props.singleLine
                      ? event.target.value.replace(LINE_BREAKS, " ")
                      : event.target.value,
                  })
                }
              />
              {error ? (
                <p id={`${field}-error`} role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </FieldSet>
  );
}
