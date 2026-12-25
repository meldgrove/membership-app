import type { ReactNode } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Target } from "lucide-react";
import {
  DIMENSION_GROUPS,
  DIMENSION_LABELS,
  GROUP_LABELS,
  type Dimension,
} from "@membership/shared/dimensions";
import type { Results } from "@membership/shared/api/member";
import { roundScore, type Answer, type DimensionScores } from "@membership/shared/scoring";
import { Badge } from "@meldgrove/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@meldgrove/ui/table";
import { cn } from "@meldgrove/ui/utils";
import type { ScoreSeries } from "@membership/client/charts";
import { useFormatter } from "@membership/client/format";
import { useLocale, useT } from "@membership/client/i18n";
import { common, labels } from "@/lib/common";
import { TextLink } from "./parts";

export const hasScores = (scores: DimensionScores) => Object.values(scores).some((score) => score !== null);

/** The newest closed round, the one before, and what there is to draw. */
export function latestScores(results: Results) {
  const latest = results.rounds.at(-1);
  const before = results.rounds.at(-2);
  return { latest, before, peers: hasScores(results.peers) ? results.peers : null };
}

export function useScoreSeries(results: Results): ScoreSeries[] {
  const t = useT(common);
  const { latest, before, peers } = latestScores(results);
  const series: ScoreSeries[] = [];
  if (latest) series.push({ key: "now", label: t("now"), scores: latest.scores });
  if (before) series.push({ key: "before", label: t("before"), scores: before.scores });
  if (peers) series.push({ key: "peers", label: t("peersLong"), scores: peers });
  return series;
}

/** "+0,4 höher": the sign, a word and an arrow say it without color. */
export function Change(props: { current: number | null; previous: number | null; className?: string }) {
  const t = useT(common);
  const format = useFormatter();
  const text = format.change(props.current, props.previous);
  if (text === null)
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{t("noValue")}</span>
      </span>
    );
  const difference = roundScore(props.current!) - roundScore(props.previous!);
  const direction = difference > 0 ? "higher" : difference < 0 ? "lower" : "same";
  const Icon = { higher: ArrowUp, lower: ArrowDown, same: ArrowRight }[direction];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap tabular-nums", props.className)}>
      <Icon
        aria-hidden
        className={cn("size-3.5 shrink-0", direction === "higher" ? "text-success" : "text-muted-foreground")}
      />
      {direction === "same" ? null : text}
      <span className={direction === "same" ? undefined : "text-muted-foreground"}>{t(direction)}</span>
    </span>
  );
}

/** The answer to one statement in words, with its number if it has one. */
export function AnswerText({ answer }: { answer: Answer | undefined }) {
  const t = useT(labels);
  if (typeof answer !== "number")
    return (
      <p className="text-muted-foreground">
        {t(answer === undefined ? "unanswered" : answer === null ? "unsure" : "not_applicable")}
      </p>
    );
  return (
    <p className="font-medium">
      <span className="tabular-nums">{answer}</span>
      <span className="text-muted-foreground font-normal">, {t(`scale${answer as 1 | 2 | 3 | 4 | 5}`)}</span>
    </p>
  );
}

export function FocusBadge() {
  const t = useT(common);
  return (
    <Badge variant="secondary">
      <Target aria-hidden />
      {t("focus")}
    </Badge>
  );
}

/** Every dimension with its numbers: the text version of the radar. Small screens show fewer columns. */
export function ScoreTable(props: { results: Results; grouped?: boolean }) {
  const t = useT(common);
  const locale = useLocale();
  const format = useFormatter();
  const { latest, before, peers } = latestScores(props.results);
  if (!latest) return null;
  const columns = 2 + Number(Boolean(before)) + Number(Boolean(peers));

  const row = (dimension: Dimension): ReactNode => {
    return (
      <TableRow key={dimension}>
        <th scope="row" className="py-2.5 pr-2 text-left font-normal">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <TextLink to={`/results/${dimension}`} className="font-medium">
              {DIMENSION_LABELS[dimension][locale]}
            </TextLink>
            {props.results.focus.includes(dimension) ? <FocusBadge /> : null}
          </span>
          {peers ? (
            <span className="text-muted-foreground block text-xs tabular-nums @lg:hidden">
              {t("peers")} {format.score(peers[dimension])}
            </span>
          ) : null}
        </th>
        <TableCell className="text-right text-base font-semibold tabular-nums">
          {format.score(latest.scores[dimension])}
        </TableCell>
        {before ? (
          <TableCell className="text-right">
            <Change current={latest.scores[dimension]} previous={before.scores[dimension]} />
          </TableCell>
        ) : null}
        {peers ? (
          <TableCell className="hidden text-right tabular-nums @lg:table-cell">
            {format.score(peers[dimension])}
          </TableCell>
        ) : null}
      </TableRow>
    );
  };

  return (
    <div className="@container">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-0">{t("dimension")}</TableHead>
            <TableHead className="text-right">{t("now")}</TableHead>
            {before ? <TableHead className="text-right">{t("change")}</TableHead> : null}
            {peers ? <TableHead className="hidden text-right @lg:table-cell">{t("peers")}</TableHead> : null}
          </TableRow>
        </TableHeader>
        {props.grouped ? (
          DIMENSION_GROUPS.map((group) => (
            <TableBody key={group.key} className="border-b last:border-0">
              <TableRow className="border-0 hover:bg-transparent">
                <th
                  scope="rowgroup"
                  colSpan={columns}
                  className="text-muted-foreground pt-5 pb-1 text-left text-xs font-medium"
                >
                  {GROUP_LABELS[group.key][locale]}
                </th>
              </TableRow>
              {group.dimensions.map(row)}
            </TableBody>
          ))
        ) : (
          <TableBody>{DIMENSION_GROUPS.flatMap((group) => group.dimensions.map(row))}</TableBody>
        )}
      </Table>
    </div>
  );
}
