import { DIMENSION_LABELS, DIMENSIONS } from "@membership/shared/dimensions";
import { MIN_RESPONDENTS } from "@membership/shared/scoring";
import type { AdminRound, OrganizationDetail } from "@membership/shared/api/admin";
import { ScoreRadar, type ScoreSeries } from "@membership/client/charts";
import { useFormatter } from "@membership/client/format";
import { useLocalized, useT } from "@membership/client/i18n";
import { DataTable, type Column } from "@/components/data-table";
import { Section, SectionEmpty } from "@/components/section";
import { ShareBar } from "@/components/share-bar";
import { StatusBadge } from "@/components/status";
import { common } from "@/lib/texts";
import { messages } from "./messages";

const SHOWN_ROUNDS = 4;

type ScoredRound = AdminRound & { scores: NonNullable<AdminRound["scores"]> };
const hasScores = (round: AdminRound): round is ScoredRound => round.scores !== null;

export function RoundsSection({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  const { rounds } = organization;
  const columns: Column<AdminRound>[] = [
    {
      key: "number",
      header: t("roundColumn"),
      narrow: "title",
      cell: (round) => <span className="font-medium">{t("roundName", { number: round.number })}</span>,
    },
    {
      key: "period",
      header: tc("status"),
      narrow: "corner",
      cell: (round) =>
        round.closedAt ? (
          <span className="text-muted-foreground tabular-nums">
            {t("roundPeriod", { from: format.date(round.openedAt), to: format.date(round.closedAt) })}
          </span>
        ) : (
          <StatusBadge tone="good">{t("roundRunning", { date: format.date(round.dueOn) })}</StatusBadge>
        ),
    },
    {
      key: "participation",
      header: t("participation"),
      narrow: "plain",
      cell: (round) => (
        <span className="flex items-center gap-3 tabular-nums">
          <ShareBar part={round.respondents} whole={round.invited} className="w-20 shrink-0" />
          {tc("of", { part: round.respondents, whole: round.invited })}
          {round.status === "closed" && !round.scores ? (
            <span className="text-muted-foreground">{t("tooFew")}</span>
          ) : null}
        </span>
      ),
    },
  ];
  return (
    <Section title={t("rounds")} flush>
      {rounds.length > 0 ? (
        <>
          <DataTable label={t("rounds")} columns={columns} rows={rounds} rowKey={(round) => round.id} />
          {rounds.some((round) => !round.scores) ? (
            <p className="text-muted-foreground border-t px-4 py-3 text-xs">
              {t("tooFewText", { count: MIN_RESPONDENTS })}
            </p>
          ) : null}
        </>
      ) : (
        <SectionEmpty title={t("noRounds")}>{t("noRoundsText")}</SectionEmpty>
      )}
    </Section>
  );
}

/** The scores of ended rounds with enough respondents: the newest as a chart, all of them as a table. */
export function ScoresSection({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  const localized = useLocalized();
  const format = useFormatter();
  const scored = organization.rounds.filter(hasScores);
  const [latest, before] = scored;
  if (!latest)
    return organization.rounds.length > 0 ? (
      <Section title={t("scores")} flush>
        <SectionEmpty title={t("scoresNone")}>
          {organization.rounds.every((round) => round.status === "open")
            ? t("scoresOpen")
            : t("tooFewText", { count: MIN_RESPONDENTS })}
        </SectionEmpty>
      </Section>
    ) : null;

  const series: ScoreSeries[] = [
    { key: "now", label: t("roundName", { number: latest.number }), scores: latest.scores },
  ];
  if (before)
    series.push({
      key: "before",
      label: t("roundName", { number: before.number }),
      scores: before.scores,
    });
  // Oldest first, so time runs from left to right.
  const shown = scored.slice(0, SHOWN_ROUNDS).reverse();
  return (
    <Section title={t("scores")} description={t("scoresText")}>
      <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <ScoreRadar series={series} />
        <div className="min-w-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th scope="col" className="py-2 text-left font-medium">
                  {t("dimension")}
                </th>
                {shown.map((round) => (
                  <th
                    key={round.id}
                    scope="col"
                    className="py-2 pl-2 text-right font-medium whitespace-nowrap"
                    title={round.closedAt ? format.date(round.closedAt) : undefined}
                  >
                    <span aria-hidden="true">{round.number}</span>
                    <span className="sr-only">{t("roundName", { number: round.number })}</span>
                  </th>
                ))}
                {before ? (
                  <th scope="col" className="py-2 pl-3 text-right font-medium">
                    {t("change")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {DIMENSIONS.map((dimension) => (
                <tr key={dimension} className="border-b last:border-b-0">
                  <th scope="row" className="py-2 text-left font-normal">
                    {localized(DIMENSION_LABELS[dimension])}
                    {organization.focus.includes(dimension) ? (
                      <span className="text-muted-foreground text-xs"> · {t("focus")}</span>
                    ) : null}
                  </th>
                  {shown.map((round) => (
                    <td
                      key={round.id}
                      className={
                        round === latest
                          ? "py-2 pl-2 text-right font-medium tabular-nums"
                          : "text-muted-foreground py-2 pl-2 text-right tabular-nums"
                      }
                    >
                      {format.score(round.scores[dimension])}
                    </td>
                  ))}
                  {before ? (
                    <td className="py-2 pl-3 text-right tabular-nums">
                      {format.change(latest.scores[dimension], before.scores[dimension]) ?? "–"}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Section>
  );
}
