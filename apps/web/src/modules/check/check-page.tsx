import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CircleCheck, Mail } from "lucide-react";
import { toast } from "sonner";
import type { RoundList, RoundSummary } from "@membership/shared/api/member";
import { MIN_RESPONDENTS } from "@membership/shared/scoring";
import { Badge } from "@meldgrove/ui/badge";
import { Button } from "@meldgrove/ui/button";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import { Progress } from "@meldgrove/ui/progress";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { useMay } from "@/app/me";
import { AppPage } from "@/app/page";
import { QueryView, Section } from "@/components/parts";
import { common, useErrorToast } from "@/lib/common";
import { teamQuery } from "@/modules/team/api";
import { roundsQuery, useCloseRound, useStartRound } from "./api";
import { messages } from "./messages";

/** How many people have answered, as a bar and in words. */
export function RoundProgress({ round }: { round: RoundSummary }) {
  const t = useT(messages);
  return (
    <div className="grid gap-2">
      <p className="text-sm">{t("progress", { count: round.respondents, of: round.invited })}</p>
      <Progress
        value={round.invited ? (round.respondents / round.invited) * 100 : 0}
        aria-hidden="true"
        className="bg-muted *:bg-(--series-now)"
      />
    </div>
  );
}

function MissingPeople() {
  const t = useT(messages);
  const team = useQuery(teamQuery);
  const missing = team.data?.members.filter((member) => member.answered === false) ?? [];
  if (missing.length === 0) return null;
  const mail = `mailto:?${new URLSearchParams({
    bcc: missing.map((member) => member.email).join(","),
    subject: t("writeSubject"),
  })
    .toString()
    .replaceAll("+", "%20")}`;
  return (
    <Section
      title={t("missingTitle")}
      description={t("missingText")}
      action={
        <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
          <a href={mail}>
            <Mail />
            {t("write")}
          </a>
        </Button>
      }
    >
      <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {missing.map((member) => (
          <li key={member.id} className="min-w-0 text-sm">
            <p className="font-medium break-words">{member.name || member.email}</p>
            <p className="text-muted-foreground text-xs break-words">
              {member.status === "invited" ? t("invited") : member.email}
            </p>
          </li>
        ))}
      </ul>
      <Button asChild variant="outline" className="mt-4 w-full sm:hidden">
        <a href={mail}>
          <Mail />
          {t("write")}
        </a>
      </Button>
    </Section>
  );
}

function OpenRound({ round }: { round: RoundSummary }) {
  const t = useT(messages);
  const format = useFormatter();
  const may = useMay();
  const close = useCloseRound();
  const showError = useErrorToast();
  const [closing, setClosing] = useState(false);
  const missing = round.invited - round.respondents;
  const closable = round.respondents >= MIN_RESPONDENTS;

  return (
    <>
      <Section
        title={t("openTitle", { number: round.number })}
        description={t("openUntil", { date: format.date(round.dueOn) })}
      >
        <div className="grid gap-6">
          <RoundProgress round={round} />
          {round.mine === "submitted" ? (
            <div className="flex gap-3 text-sm">
              <CircleCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
              <div className="space-y-1">
                <p className="font-medium">{t("sent")}</p>
                <p className="text-muted-foreground">{t("waiting")}</p>
              </div>
            </div>
          ) : (
            <div className="grid justify-items-start gap-3">
              <p className="text-muted-foreground text-sm">
                {t(round.mine === "draft" ? "draft" : "minutes")}
              </p>
              {may.change ? (
                <Button asChild size="lg" className="w-full sm:w-fit">
                  <Link to={`/check/${round.id}`}>{t(round.mine === "draft" ? "continue" : "start")}</Link>
                </Button>
              ) : null}
            </div>
          )}
          {may.lead ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <p className="text-muted-foreground text-sm">{t(closable ? "closeHint" : "closeLater")}</p>
              {closable ? (
                <Button variant="outline" onClick={() => setClosing(true)}>
                  {t("close")}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </Section>
      {may.lead ? <MissingPeople /> : null}
      <ConfirmDialog
        open={closing}
        onOpenChange={setClosing}
        title={t("closeTitle", { number: round.number })}
        description={t("closeText")}
        confirmLabel={t("close")}
        onConfirm={async () => {
          await close.mutateAsync(round.id, { onError: showError });
          toast.success(t("closed", { number: round.number }));
        }}
      >
        {missing > 0 ? (
          <p className="text-muted-foreground text-sm max-sm:text-center">
            {t("closeMissing", { count: missing })}
          </p>
        ) : null}
      </ConfirmDialog>
    </>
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
  const enough = list.people >= MIN_RESPONDENTS;
  const hint = may.lead
    ? t(!enough ? "tooFew" : first ? "firstText" : "startNowText")
    : t(first ? "memberFirst" : "memberNext");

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
        {may.lead && !enough ? (
          <Button asChild className="w-full sm:w-fit">
            <Link to="/team">{t("inviteTeam")}</Link>
          </Button>
        ) : null}
        {may.lead && enough ? (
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
            {round.mine === "submitted" ? <Badge variant="secondary">{t("mineSubmitted")}</Badge> : null}
            <p className="text-muted-foreground w-full tabular-nums sm:w-40 sm:text-right">
              {tc("respondents", { count: round.respondents, of: round.invited })}
            </p>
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
