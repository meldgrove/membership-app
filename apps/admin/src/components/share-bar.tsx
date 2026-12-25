import type { ReactNode } from "react";
import { cn } from "@meldgrove/ui/utils";

/** A thin bar for a part of a whole. Decoration: the numbers always stand next to it. */
export function ShareBar(props: { part: number; whole: number; className?: string }) {
  const share = props.whole > 0 ? Math.min(1, props.part / props.whole) : 0;
  return (
    <span
      aria-hidden="true"
      className={cn("bg-muted block h-1.5 overflow-hidden rounded-full", props.className)}
    >
      <span className="block h-full rounded-full bg-(--series-now)" style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/** One line of a bar list: the name, the number, and the bar below. */
export function BarRow(props: { label: ReactNode; value: ReactNode; part: number; whole: number }) {
  return (
    <li className="grid gap-1.5 text-sm">
      <span className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 wrap-break-word">{props.label}</span>
        <span className="text-muted-foreground shrink-0 tabular-nums">{props.value}</span>
      </span>
      <ShareBar part={props.part} whole={props.whole} className="h-2" />
    </li>
  );
}
