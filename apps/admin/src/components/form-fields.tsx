import { useId, type ComponentProps, type ReactNode } from "react";
import type { Locale } from "@membership/shared/dimensions";
import { useT } from "@membership/client/i18n";
import { Alert, AlertDescription } from "@meldgrove/ui/alert";
import { Field, FieldDescription, FieldError, FieldLabel } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { NativeSelect, NativeSelectOption } from "@meldgrove/ui/native-select";
import { Textarea } from "@meldgrove/ui/textarea";
import { cn } from "@meldgrove/ui/utils";
import { common } from "@/lib/texts";

type Shared = { label: ReactNode; error?: string; hint?: ReactNode; fieldClassName?: string };

/** The label, hint and message around one control, tied to it for screen readers. */
function Labelled(
  props: Shared & {
    children: (control: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
  },
) {
  const id = useId();
  const described = props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined;
  return (
    <Field data-invalid={props.error ? true : undefined} className={cn("gap-2", props.fieldClassName)}>
      <FieldLabel htmlFor={id}>{props.label}</FieldLabel>
      {props.children({ id, "aria-invalid": props.error ? true : undefined, "aria-describedby": described })}
      {props.error ? (
        <FieldError id={`${id}-error`}>{props.error}</FieldError>
      ) : props.hint ? (
        <FieldDescription id={`${id}-hint`}>{props.hint}</FieldDescription>
      ) : null}
    </Field>
  );
}

const shared = ({ label, error, hint, fieldClassName }: Shared) => ({ label, error, hint, fieldClassName });
const own = <T extends Shared>(props: T) => {
  const { label: _label, error: _error, hint: _hint, fieldClassName: _class, ...rest } = props;
  return rest;
};

export function TextField(props: Shared & ComponentProps<typeof Input>) {
  return <Labelled {...shared(props)}>{(control) => <Input {...own(props)} {...control} />}</Labelled>;
}

export function TextAreaField(props: Shared & ComponentProps<typeof Textarea>) {
  return <Labelled {...shared(props)}>{(control) => <Textarea {...own(props)} {...control} />}</Labelled>;
}

export function SelectField<T extends string>(
  props: Shared & {
    value: T;
    options: { value: T; label: string }[];
    onChange: (value: T) => void;
    disabled?: boolean;
  },
) {
  return (
    <Labelled {...shared(props)}>
      {(control) => (
        <NativeSelect
          {...control}
          wrapperClassName="w-full"
          disabled={props.disabled}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value as T)}
        >
          {props.options.map((option) => (
            <NativeSelectOption key={option.value} value={option.value}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
    </Labelled>
  );
}

export function LocaleField(props: { value: Locale; onChange: (locale: Locale) => void; hint?: string }) {
  const t = useT(common);
  return (
    <SelectField
      label={t("language")}
      hint={props.hint}
      value={props.value}
      onChange={props.onChange}
      options={[
        { value: "de", label: t("german") },
        { value: "en", label: t("english") },
      ]}
    />
  );
}

/** What went wrong with the whole form. */
export function FormError(props: { message?: string }) {
  return props.message ? (
    <Alert variant="destructive">
      <AlertDescription>{props.message}</AlertDescription>
    </Alert>
  ) : null;
}
