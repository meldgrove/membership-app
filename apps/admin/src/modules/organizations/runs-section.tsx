import type { OrganizationDetail } from "@membership/shared/api/admin";
import { DIMENSION_LABELS } from "@membership/shared/dimensions";
import { useFormatter } from "@membership/client/format";
import { useLocalized, useT } from "@membership/client/i18n";
import { Section, SectionEmpty } from "@/components/section";
import { StatusBadge, type Tone } from "@/components/status";
import { messages } from "./messages";

type Run = OrganizationDetail["runs"][number];

function RunBadge({ run }: { run: Run }) {
  const t = useT(messages);
  if (run.status === "running") {
    const tone: Tone = run.lastCheckIn && run.lastCheckIn.state !== "on_track" ? "warn" : "good";
    return <StatusBadge tone={tone}>{t("running")}</StatusBadge>;
  }
  if (run.status === "stopped") return <StatusBadge tone="quiet">{t("stopped")}</StatusBadge>;
  return (
    <StatusBadge tone={run.outcome === "worked" ? "good" : "quiet"}>
      {t(run.outcome ?? "finished")}
    </StatusBadge>
  );
}

export function RunsSection({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  const localized = useLocalized();
  const format = useFormatter();
  if (organization.runs.length === 0)
    return (
      <Section title={t("runs")} flush>
        <SectionEmpty title={t("noRuns")}>{t("noRunsText")}</SectionEmpty>
      </Section>
    );
  return (
    <Section title={t("runs")} flush>
      <ul>
        {organization.runs.map((run) => (
          <li key={run.id} className="space-y-1 border-b px-4 py-3 text-sm last:border-b-0">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <p className="font-medium">{localized(run.experiment.title)}</p>
              <RunBadge run={run} />
            </div>
            <p className="text-muted-foreground">
              {localized(DIMENSION_LABELS[run.experiment.dimension])}
              {" · "}
              {run.finishedAt
                ? t("runFinished", { from: format.date(run.startedOn), to: format.date(run.finishedAt) })
                : t("runStarted", { date: format.date(run.startedOn) })}
              {", "}
              {run.owner ? t("owner", { name: run.owner.name }) : t("noOwner")}
            </p>
            {run.status === "running" ? (
              <p className="text-muted-foreground">
                {run.lastCheckIn
                  ? t("lastCheckIn", {
                      when: format.relative(run.lastCheckIn.createdAt),
                      state: t(run.lastCheckIn.state),
                    })
                  : t("noCheckIn")}
                {run.nextCheckInOn ? `, ${t("nextCheckIn", { date: format.date(run.nextCheckInOn) })}` : null}
              </p>
            ) : null}
            {run.lastNote && run.status === "running" ? (
              <blockquote className="border-l-2 pl-3 wrap-break-word whitespace-pre-wrap">
                {run.lastNote}
              </blockquote>
            ) : null}
            {run.learning ? (
              <p className="wrap-break-word whitespace-pre-wrap">
                <span className="text-muted-foreground">{t("learning")}: </span>
                {run.learning}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}
