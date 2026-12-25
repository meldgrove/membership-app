import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesCombined, Download, FileText, ShieldAlert } from "lucide-react";
import { DIMENSION_LABELS, DIMENSIONS } from "@membership/shared/dimensions";
import type { ClosedRound, Results } from "@membership/shared/api/member";
import { MIN_RESPONDENTS } from "@membership/shared/scoring";
import { Button } from "@meldgrove/ui/button";
import { Checkbox } from "@meldgrove/ui/checkbox";
import { EmptyState } from "@meldgrove/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@meldgrove/ui/table";
import { apiUrl } from "@membership/client/api";
import { ScoreRadar, SeriesMark, type SeriesKey } from "@membership/client/charts";
import { useFormatter } from "@membership/client/format";
import { useLocale, useT } from "@membership/client/i18n";
import { AppPage } from "@/app/page";
import { Notice, QueryView, Section, TextLink } from "@/components/parts";
import { ScoreTable, useScoreSeries } from "@/components/scores";
import { common } from "@/lib/common";
import { resultsQuery } from "./api";
import { FocusSection } from "./focus";
import { messages } from "./messages";

/** Averages of one or two people nearly name them. */
export function FewRespondentsNotice() {
  const t = useT(messages);
  return (
    <Notice icon={<ShieldAlert aria-hidden />} title={t("fewTitle")}>
      {t("fewText")}
    </Notice>
  );
}

function PictureSection({ results }: { results: Results }) {
  const t = useT(messages);
  const tc = useT(common);
  const series = useScoreSeries(results);
  const [hidden, setHidden] = useState<SeriesKey[]>([]);
  const compared = series.filter(({ key }) => key !== "now");
  return (
    <Section title={t("picture")} description={t("pictureText")}>
      <ScoreRadar series={series.filter(({ key }) => !hidden.includes(key))} legend={false} />
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
        <span className="flex items-center gap-2 px-2">
          <SeriesMark series="now" />
          {tc("now")}
        </span>
        {compared.map(({ key, label }) => (
          <label
            key={key}
            className="has-data-[state=unchecked]:text-muted-foreground flex min-h-8 cursor-pointer items-center gap-2 px-2"
          >
            <Checkbox
              checked={!hidden.includes(key)}
              aria-label={`${t("show")}: ${label}`}
              onCheckedChange={(on) =>
                setHidden(on ? hidden.filter((item) => item !== key) : [...hidden, key])
              }
            />
            <SeriesMark series={key} />
            {label}
          </label>
        ))}
      </div>
      {series.some(({ key }) => key === "peers") ? null : (
        <p className="text-muted-foreground mx-auto mt-4 max-w-sm text-center text-xs text-balance">
          {t("peersMissing")}
        </p>
      )}
    </Section>
  );
}

function HistorySection({ rounds }: { rounds: ClosedRound[] }) {
  const t = useT(messages);
  const tc = useT(common);
  const locale = useLocale();
  const format = useFormatter();
  const newestFirst = [...rounds].reverse();
  return (
    <Section title={t("history")} description={t("historyText")}>
      <Table scrollLabel={t("history")}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="bg-card sticky left-0 pl-0">{tc("dimension")}</TableHead>
            {newestFirst.map((round) => (
              <TableHead key={round.id} className="h-auto py-2 text-right">
                {tc("round", { number: round.number })}
                <span className="text-muted-foreground block text-xs font-normal">
                  {format.date(round.closedAt)}
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {DIMENSIONS.map((dimension) => (
            <TableRow key={dimension} className="hover:bg-transparent">
              <th scope="row" className="bg-card sticky left-0 py-2.5 pr-3 text-left font-normal">
                {DIMENSION_LABELS[dimension][locale]}
              </th>
              {newestFirst.map((round, index) => (
                <TableCell
                  key={round.id}
                  className={index === 0 ? "text-right font-medium tabular-nums" : "text-right tabular-nums"}
                >
                  <TextLink
                    to={`/results/${dimension}`}
                    search={index === 0 ? {} : { round: round.id }}
                    aria-label={`${DIMENSION_LABELS[dimension][locale]}, ${tc("round", { number: round.number })}: ${format.score(round.scores[dimension])}`}
                  >
                    {format.score(round.scores[dimension])}
                  </TextLink>
                </TableCell>
              ))}
            </TableRow>
          ))}
          <TableRow className="text-muted-foreground hover:bg-transparent">
            <th scope="row" className="bg-card sticky left-0 py-2.5 pr-3 text-left font-normal">
              {t("people")}
            </th>
            {newestFirst.map((round) => (
              <TableCell key={round.id} className="text-right tabular-nums">
                {`${round.respondents} / ${round.invited}`}
              </TableCell>
            ))}
          </TableRow>
        </TableBody>
      </Table>
    </Section>
  );
}

function ResultsView({ results }: { results: Results }) {
  const t = useT(messages);
  const locale = useLocale();
  const format = useFormatter();
  const latest = results.rounds.at(-1);

  if (!latest)
    return (
      <AppPage title={t("title")}>
        <EmptyState
          icon={<ChartNoAxesCombined />}
          title={t("emptyTitle")}
          description={t("emptyText")}
          action={
            <Button asChild>
              <Link to="/check">{t("toCheck")}</Link>
            </Button>
          }
        />
      </AppPage>
    );

  return (
    <AppPage
      title={t("title")}
      description={t("description", {
        number: latest.number,
        date: format.date(latest.closedAt),
        count: latest.respondents,
        of: latest.invited,
      })}
      actions={
        <>
          <Button asChild variant="outline">
            <a href={apiUrl("/results/report.pdf", { locale })} download>
              <FileText />
              {t("pdf")}
            </a>
          </Button>
          <Button asChild variant="outline">
            <a
              href={apiUrl("/results/export.csv", { locale })}
              download
              aria-label={t("csvLong")}
              title={t("csvLong")}
            >
              <Download />
              {t("csv")}
            </a>
          </Button>
        </>
      }
    >
      {latest.respondents < MIN_RESPONDENTS ? <FewRespondentsNotice /> : null}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <PictureSection results={results} />
          <FocusSection results={results} />
        </div>
        <Section title={t("table")} description={t("tableText")}>
          <ScoreTable results={results} grouped showMine />
        </Section>
      </div>
      {results.rounds.length > 1 ? <HistorySection rounds={results.rounds} /> : null}
    </AppPage>
  );
}

export function ResultsPage() {
  const query = useQuery(resultsQuery);
  return <QueryView query={query}>{(results) => <ResultsView results={results} />}</QueryView>;
}
