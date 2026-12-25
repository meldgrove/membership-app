import type { OrganizationState } from "@membership/shared/api/member";
import { useT } from "@membership/client/i18n";
import { useFormatter } from "@membership/client/format";
import { Badge } from "@meldgrove/ui/badge";
import { cn } from "@meldgrove/ui/utils";
import { common } from "@/lib/texts";

export type Tone = "good" | "warn" | "quiet";
const DOTS: Record<Tone, string> = {
  good: "bg-success",
  warn: "bg-warning",
  quiet: "bg-muted-foreground/50",
};

/** A state in words with a colored dot. */
export function StatusBadge(props: { tone: Tone; children: string }) {
  return (
    <Badge variant="outline" className="gap-1.5 font-normal">
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", DOTS[props.tone])} />
      {props.children}
    </Badge>
  );
}

export function OrganizationStateBadge({ state }: { state: OrganizationState }) {
  const t = useT(common);
  return (
    <StatusBadge tone={state === "active" ? "good" : state === "paused" ? "warn" : "quiet"}>
      {t(state)}
    </StatusBadge>
  );
}

/** A calendar date in words ("vor 3 Tagen"), the exact day on hover. */
export function LastActive({ on }: { on: string | null }) {
  const t = useT(common);
  const format = useFormatter();
  if (!on) return <span className="text-muted-foreground">{t("never")}</span>;
  return (
    <time dateTime={on} title={format.date(on)}>
      {format.day(on)}
    </time>
  );
}

export function Moment({ iso }: { iso: string }) {
  const format = useFormatter();
  return (
    <time dateTime={iso} title={format.dateTime(iso)}>
      {format.relative(iso)}
    </time>
  );
}
