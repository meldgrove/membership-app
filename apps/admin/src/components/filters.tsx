import { useEffect, useId, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { NativeSelect, NativeSelectOption } from "@meldgrove/ui/native-select";
import { Input } from "@meldgrove/ui/input";
import { cn } from "@meldgrove/ui/utils";
import { useDebounced } from "@/hooks/use-debounced";

/** One row of filters; on phones the search takes a full line and the choices share the next ones. */
export function FilterBar(props: { children: ReactNode; className?: string }) {
  return (
    <div
      role="search"
      className={cn("grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center", props.className)}
    >
      {props.children}
    </div>
  );
}

/** Writes to the address a moment after the last key press. */
export function SearchField(props: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const [text, setText] = useState(props.value ?? "");
  const [applied, setApplied] = useState(props.value ?? "");
  // The address changed by itself, e.g. with the back button.
  if ((props.value ?? "") !== applied) {
    setApplied(props.value ?? "");
    setText(props.value ?? "");
  }
  const settled = useDebounced(text.trim());
  const { onChange } = props;
  useEffect(() => {
    if (settled !== applied && settled === text.trim()) {
      setApplied(settled);
      onChange(settled || undefined);
    }
  }, [settled, applied, text, onChange]);
  return (
    <div className="relative col-span-2 sm:w-60">
      <Search
        className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
        aria-hidden
      />
      <Input
        type="search"
        className="pl-8"
        aria-label={props.label}
        placeholder={props.label}
        maxLength={100}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </div>
  );
}

export function FilterSelect<T extends string>(props: {
  label: string;
  /** The entry for "no filter". */
  all: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (value: T | undefined) => void;
  className?: string;
}) {
  return (
    <NativeSelect
      aria-label={props.label}
      wrapperClassName={cn("w-full sm:w-auto sm:max-w-48", props.className)}
      className={cn("truncate", props.value !== undefined && "border-foreground/40 font-medium")}
      value={props.value ?? ""}
      onChange={(event) => props.onChange((event.target.value || undefined) as T | undefined)}
    >
      <NativeSelectOption value="">{props.all}</NativeSelectOption>
      {props.options.map((option) => (
        <NativeSelectOption key={option.value} value={option.value}>
          {option.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

export function DateFilter(props: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 items-center gap-2 max-sm:flex-col max-sm:items-stretch max-sm:gap-1">
      <label htmlFor={id} className="text-muted-foreground shrink-0 text-sm">
        {props.label}
      </label>
      <Input
        id={id}
        type="date"
        className="w-full sm:w-38"
        value={props.value ?? ""}
        onChange={(event) => props.onChange(event.target.value || undefined)}
      />
    </div>
  );
}
