import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import type { RoundList, RoundSummary } from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import { Progress } from "@meldgrove/ui/progress";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { useMay } from "@/app/me";
import { AppPage } from "@/app/page";
import { QueryView, Section } from "@/components/parts";
import { common, useErrorToast } from "@/lib/common";
import { roundsQuery, useStartRound } from "./api";
import { messages } from "./messages";

/** How many statements have an answer, as a bar and in words. */
export function RoundProgress({ round }: { round: RoundSummary }) {
  const t = useT(messages);
  return (
    <div className="grid gap-2">
      <p className="text-sm">{t("progress", { count: round.answered, of: round.total })}</p>
      <Progress
        value={(round.answered / round.total) * 100}
        aria-hidden="true"
        className="bg-muted *:bg-(--series-now)"
      />
    </div>
  );
}

function OpenRound({ round }: { round: RoundSummary }) {
  const t = useT(messages);
  const format = useFormatter();
  const may = useMay();
  const started = round.answered > 0;
  const hint = may.lead ? (started ? "draft" : "minutes") : may.change ? "memberOpen" : "pausedOpen";
  const action = may.lead ? (started ? "continue" : "start") : "look";

  return (
    <Section
      title={t("openTitle", { number: round.number })}
      description={t("openUntil", { date: format.date(round.dueOn) })}
    >
      <div className="grid gap-6">
        <RoundProgress round={round} />
        <div className="grid justify-items-start gap-3">
          <p className="text-muted-foreground max-w-prose text-sm text-pretty">{t(hint)}</p>
          <Button asChild size="lg" variant={may.lead ? "default" : "outline"} className="w-full sm:w-fit">
            <Link to={`/check/${round.id}`}>{t(action)}</Link>
          </Button>
        </div>
      </div>
    </Section>
  );
}

function NoOpenRound({ first, list }: { first: boolean; list: RoundList }) {
  const t = useT(messages);
  const format = useFormatter();
  const may = useMay();
  const start = useStartRound();
  const showError = useErrorToast();
  const [starting, setStarting] = useState(false);
  const next = list.nextRoundOn ? t("nextOn", { date: format.date(list.nextRoundOn) }) : null;
  const hint = may.lead ? t(first ? "firstText" : "startNowText") : t(first ? "memberFirst" : "memberNext");

  return (
    <Section title={t(first && may.lead ? "firstTitle" : "noneTitle")}>
      <div className="grid gap-5 text-sm">
        <div className="max-w-prose space-y-2 text-pretty">
          {next ? (
            <p className="flex items-center gap-2 font-medium">
              <CalendarClock className="size-4 shrink-0" aria-hidden />
              {next}
            </p>
          ) : null}
          <p className="text-muted-foreground">{may.change ? hint : t("pausedHint")}</p>
        </div>
        {may.lead ? (
          <Button
            variant={first ? "default" : "outline"}
            className="w-full sm:w-fit"
            onClick={() => setStarting(true)}
          >
            {t("startRound")}
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={starting}
        onOpenChange={setStarting}
        title={t("startTitle")}
        description={t("startText")}
        confirmLabel={t("startRound")}
        onConfirm={async () => {
          const round = await start.mutateAsync(undefined, { onError: showError });
          toast.success(t("started", { number: round.number }));
        }}
      />
    </Section>
  );
}

function PastRounds({ rounds }: { rounds: RoundSummary[] }) {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  if (rounds.length === 0) return null;
  return (
    <Section
      title={t("past")}
      action={
        <Button asChild variant="outline" size="sm">
          <Link to="/results">{t("lastResults")}</Link>
        </Button>
      }
    >
      <ul className="divide-y">
        {rounds.map((round) => (
          <li
            key={round.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm first:pt-0 last:pb-0"
          >
            <div className="min-w-0 flex-1">
              <p className="font-medium">{tc("round", { number: round.number })}</p>
              <p className="text-muted-foreground">{t("pastRow", { date: format.date(round.closedAt!) })}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function CheckView({ list }: { list: RoundList }) {
  const t = useT(messages);
  const open = list.rounds.find((round) => round.status === "open");
  return (
    <AppPage narrow title={t("title")} description={t("description")}>
      {open ? <OpenRound round={open} /> : <NoOpenRound first={list.rounds.length === 0} list={list} />}
      <PastRounds rounds={list.rounds.filter((round) => round.status === "closed")} />
    </AppPage>
  );
}

export function CheckPage() {
  const query = useQuery(roundsQuery);
  return <QueryView query={query}>{(list) => <CheckView list={list} />}</QueryView>;
}
