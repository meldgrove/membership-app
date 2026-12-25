import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { EllipsisVertical, UserPlus } from "lucide-react";
import { toast } from "sonner";
import type { Team, TeamMember } from "@membership/shared/api/member";
import { Badge } from "@meldgrove/ui/badge";
import { Button } from "@meldgrove/ui/button";
import { Card, CardContent } from "@meldgrove/ui/card";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@meldgrove/ui/dropdown-menu";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { useMay, useMe, useOrganization } from "@/app/me";
import { AppPage } from "@/app/page";
import { QueryView } from "@/components/parts";
import { labels, useErrorToast } from "@/lib/common";
import { teamQuery, useRemove, useResend, useSetRole } from "./api";
import { InviteDialog } from "./invite-dialog";
import { messages } from "./messages";

type Asking = { kind: "remove" | "step-down"; member: TeamMember };

function MemberMenu({ member, onAsk }: { member: TeamMember; onAsk: (asking: Asking) => void }) {
  const t = useT(messages);
  const me = useMe();
  const showError = useErrorToast();
  const resend = useResend();
  const setRole = useSetRole();
  const self = member.id === me.id;
  const changeRole = (role: TeamMember["role"]) =>
    setRole.mutate(
      { id: member.id, role },
      { onSuccess: () => toast.success(t("roleChanged")), onError: showError },
    );
  return (
    // Not modal: the confirm dialog opens from it, and two modal layers would leave the page locked.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="-mr-2"
          aria-label={t("actions", { name: member.name || member.email })}
        >
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {member.status === "invited" ? (
          <DropdownMenuItem
            onSelect={() =>
              resend.mutate(member.id, { onSuccess: () => toast.success(t("resent")), onError: showError })
            }
          >
            {t("resend")}
          </DropdownMenuItem>
        ) : null}
        {member.role === "member" ? (
          <DropdownMenuItem onSelect={() => changeRole("lead")}>{t("makeLead")}</DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onSelect={() => (self ? onAsk({ kind: "step-down", member }) : changeRole("member"))}
          >
            {t("makeMember")}
          </DropdownMenuItem>
        )}
        {self ? null : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onAsk({ kind: "remove", member })}>
              {t("remove")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MemberRow(props: {
  member: TeamMember;
  lead: boolean;
  editable: boolean;
  onAsk: (asking: Asking) => void;
}) {
  const t = useT(messages);
  const tl = useT(labels);
  const format = useFormatter();
  const me = useMe();
  const { member, lead } = props;
  // Only leads see addresses; everyone else sees who has not joined yet by its name, if any.
  const name = member.name || (lead ? member.email : t("invited"));
  return (
    <li className="flex min-h-16 items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium break-words">
          {name}
          {member.id === me.id ? (
            <span className="text-muted-foreground font-normal"> ({t("you")})</span>
          ) : null}
        </p>
        {lead ? (
          <p className="text-muted-foreground text-sm break-words">
            {[
              member.name ? member.email : null,
              member.status === "invited" ? t("invitedOn", { date: format.date(member.invitedAt) }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
      </div>
      <Badge
        variant={member.role === "lead" ? "secondary" : "outline"}
        className={member.role === "member" ? "max-sm:hidden" : undefined}
      >
        {tl(`role_${member.role}`)}
      </Badge>
      {props.editable ? <MemberMenu member={member} onAsk={props.onAsk} /> : null}
    </li>
  );
}

function TeamView({ team }: { team: Team }) {
  const t = useT(messages);
  const organization = useOrganization();
  const may = useMay();
  const showError = useErrorToast();
  const remove = useRemove();
  const setRole = useSetRole();
  const [inviting, setInviting] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [open, setOpen] = useState(false);
  const lead = organization.role === "lead";
  const free = Math.max(0, team.seats - team.members.length);

  const confirm = async () => {
    if (asking?.kind === "remove") {
      await remove.mutateAsync(asking.member.id, { onError: showError });
      toast.success(t("removed"));
    } else if (asking) {
      await setRole.mutateAsync({ id: asking.member.id, role: "member" }, { onError: showError });
      toast.success(t("roleChanged"));
    }
  };

  return (
    <AppPage
      narrow
      title={t("title")}
      description={t("description", { name: organization.name })}
      actions={
        may.lead ? (
          <Button onClick={() => setInviting(true)} disabled={free === 0}>
            <UserPlus />
            {t("invite")}
          </Button>
        ) : null
      }
    >
      <Card className="py-3">
        <CardContent>
          <ul className="divide-y">
            {team.members.map((member) => (
              <MemberRow
                key={member.id}
                member={member}
                lead={lead}
                editable={may.lead}
                onAsk={(next) => {
                  setAsking(next);
                  setOpen(true);
                }}
              />
            ))}
          </ul>
        </CardContent>
      </Card>
      {lead ? (
        <div className="text-muted-foreground max-w-prose space-y-4 text-sm text-pretty">
          <p>
            {t("seats", { used: team.members.length, seats: team.seats })}.{" "}
            {free === 0 && may.lead ? t("seatsFull") : null}
          </p>
          <div>
            <h2 className="text-foreground font-medium">{t("rolesTitle")}</h2>
            <p>{t("rolesText")}</p>
          </div>
        </div>
      ) : null}
      {inviting ? <InviteDialog free={free} onClose={() => setInviting(false)} /> : null}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={
          asking?.kind === "remove"
            ? t("removeTitle", { name: asking.member.name || asking.member.email })
            : t("selfTitle")
        }
        description={t(asking?.kind === "remove" ? "removeText" : "selfText")}
        confirmLabel={t(asking?.kind === "remove" ? "removeConfirm" : "selfConfirm")}
        destructive={asking?.kind === "remove"}
        onConfirm={confirm}
      />
    </AppPage>
  );
}

export function TeamPage() {
  const query = useQuery(teamQuery);
  return <QueryView query={query}>{(team) => <TeamView team={team} />}</QueryView>;
}
