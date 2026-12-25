import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@meldgrove/ui/field";
import { NativeSelect, NativeSelectOption } from "@meldgrove/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@meldgrove/ui/radio-group";
import { Textarea } from "@meldgrove/ui/textarea";
import { useT } from "@membership/client/i18n";
import { common } from "@/lib/common";
import { teamQuery } from "@/modules/team/api";
import { messages } from "./messages";

/** One of a few choices, as bordered rows. */
export function ChoiceField<T extends string>(props: {
  id: string;
  label: ReactNode;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string | null;
}) {
  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label" id={`${props.id}-label`} className="mb-1">
        {props.label}
      </FieldLegend>
      <RadioGroup
        value={props.value ?? ""}
        onValueChange={(value) => props.onChange(value as T)}
        aria-labelledby={`${props.id}-label`}
        aria-describedby={`${props.id}-error`}
        aria-invalid={Boolean(props.error)}
        className="grid gap-2 sm:grid-cols-3"
      >
        {props.options.map((option, index) => (
          <label
            key={option.value}
            className="hover:bg-muted/50 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-muted/50 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm leading-snug"
          >
            <RadioGroupItem id={index === 0 ? props.id : undefined} value={option.value} />
            {option.label}
          </label>
        ))}
      </RadioGroup>
      <FieldError id={`${props.id}-error`}>{props.error}</FieldError>
    </FieldSet>
  );
}

export function TextField(props: {
  id: string;
  label: string;
  hint?: string;
  placeholder?: string;
  maxLength: number;
  value: string;
  onChange: (value: string) => void;
}) {
  const tc = useT(common);
  return (
    <Field>
      <FieldLabel htmlFor={props.id} className="gap-1.5">
        {props.label}
        <span className="text-muted-foreground font-normal">{tc("optional")}</span>
      </FieldLabel>
      <Textarea
        id={props.id}
        className="min-h-20"
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        value={props.value}
        aria-describedby={props.hint ? `${props.id}-hint` : undefined}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.hint ? <FieldDescription id={`${props.id}-hint`}>{props.hint}</FieldDescription> : null}
    </Field>
  );
}

export function OwnerField(props: { value: string; onChange: (id: string) => void; error?: string | null }) {
  const t = useT(messages);
  const members = useQuery(teamQuery).data?.members ?? [];
  const known = members.some((member) => member.id === props.value);
  return (
    <Field data-invalid={Boolean(props.error)}>
      <FieldLabel htmlFor="owner">{t("ownerLabel")}</FieldLabel>
      <NativeSelect
        id="owner"
        wrapperClassName="w-full"
        value={known ? props.value : ""}
        aria-invalid={Boolean(props.error)}
        aria-describedby="owner-hint owner-error"
        onChange={(event) => props.onChange(event.target.value)}
      >
        {known ? null : <NativeSelectOption value="" />}
        {members.map((member) => (
          <NativeSelectOption key={member.id} value={member.id}>
            {member.name || member.email}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <FieldDescription id="owner-hint">{t("ownerHint")}</FieldDescription>
      <FieldError id="owner-error">{props.error}</FieldError>
    </Field>
  );
}
