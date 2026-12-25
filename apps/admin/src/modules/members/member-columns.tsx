import { Link } from "@tanstack/react-router";
import type { MemberRow } from "@membership/shared/api/admin";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import type { Column } from "@/components/data-table";
import { LastActive, StatusBadge } from "@/components/status";
import { common } from "@/lib/texts";
import { MemberActions } from "./member-actions";
import { messages } from "./messages";

/** The columns of the list of all members, and without `organization` of one organization's people. */
export function useMemberColumns(options: { organization: boolean }): Column<MemberRow>[] {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  const organization: Column<MemberRow> = {
    key: "organization",
    header: tc("organization"),
    narrow: "plain",
    cell: (row) => (
      <Link
        to={`/organizations/${row.organization.id}`}
        className="underline-offset-4 wrap-break-word hover:underline"
      >
        {row.organization.name}
      </Link>
    ),
  };
  return [
    {
      key: "name",
      header: tc("name"),
      narrow: "title",
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-medium wrap-break-word">
            {row.name || row.email}
            {row.role === "lead" ? (
              <span className="text-muted-foreground font-normal"> · {tc("lead")}</span>
            ) : null}
          </p>
          {row.name ? <p className="text-muted-foreground text-xs break-all">{row.email}</p> : null}
        </div>
      ),
    },
    ...(options.organization ? [organization] : []),
    {
      key: "status",
      header: tc("status"),
      narrow: "hide",
      cell: (row) =>
        row.status === "active" ? (
          <StatusBadge tone="good">{tc("active")}</StatusBadge>
        ) : (
          <StatusBadge tone="warn">{tc("invited")}</StatusBadge>
        ),
    },
    {
      key: "active",
      header: t("lastActive"),
      cell: (row) =>
        row.status === "invited" ? (
          <span className="text-muted-foreground">
            {t("invitedAt", { when: format.relative(row.invitedAt) })}
          </span>
        ) : (
          <LastActive on={row.lastActiveOn} />
        ),
    },
    {
      key: "answered",
      header: t("answered"),
      cell: (row) =>
        row.answered === null ? (
          <span className="text-muted-foreground">{t("noRound")}</span>
        ) : (
          t(row.answered ? "didAnswer" : "didNotAnswer")
        ),
    },
    {
      key: "actions",
      header: tc("actions"),
      narrow: "actions",
      cell: (row) => <MemberActions member={row} />,
    },
  ];
}
