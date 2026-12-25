import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Pencil, UserPlus } from "lucide-react";
import { toast } from "sonner";
import type { OrganizationDetail } from "@membership/shared/api/admin";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { Alert, AlertDescription } from "@meldgrove/ui/alert";
import { Button } from "@meldgrove/ui/button";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Spinner } from "@meldgrove/ui/spinner";
import { DataTable } from "@/components/data-table";
import { TextAreaField } from "@/components/form-fields";
import { Loaded } from "@/components/load-error";
import { Section } from "@/components/section";
import { ShareBar } from "@/components/share-bar";
import { LastActive, Moment, OrganizationStateBadge, StatusBadge } from "@/components/status";
import { useIsSuperadmin } from "@/hooks/use-me";
import { common } from "@/lib/texts";
import { useMemberColumns } from "@/modules/members/member-columns";
import { organizationQuery, useUpdateOrganization } from "./api";
import { DeleteDialog } from "./delete-dialog";
import { InviteDialog } from "./invite-dialog";
import { MembershipDialog } from "./membership-dialog";
import { messages } from "./messages";
import { RoundsSection, ScoresSection } from "./rounds-section";
import { RunsSection } from "./runs-section";

function PeopleSection({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  const [inviting, setInviting] = useState(false);
  const columns = useMemberColumns({ organization: false });
  const free = organization.seats - organization.people.length;
  return (
    <Section
      title={t("people")}
      description={free > 0 ? t("freeSeats", { count: free }) : t("noSeats", { count: organization.seats })}
      action={
        <Button variant="outline" size="sm" disabled={free <= 0} onClick={() => setInviting(true)}>
          <UserPlus aria-hidden />
          {t("invite")}
        </Button>
      }
      flush
    >
      <DataTable label={t("people")} columns={columns} rows={organization.people} rowKey={(row) => row.id} />
      {inviting ? <InviteDialog organization={organization} onClose={() => setInviting(false)} /> : null}
    </Section>
  );
}

function MembershipSection({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const update = useUpdateOrganization(organization.id);
  const [editing, setEditing] = useState(false);
  const { paused } = organization;
  const togglePaused = () =>
    update.mutate(
      { paused: !paused },
      {
        onSuccess: () => toast.success(t(paused ? "nowActive" : "nowPaused")),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <Section
      title={t("membership")}
      action={
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <Pencil aria-hidden />
          {tc("edit")}
        </Button>
      }
    >
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2.5 text-sm">
        <dt className="text-muted-foreground">{t("seatsUsed")}</dt>
        <dd className="grid gap-1.5 text-right tabular-nums">
          {tc("of", { part: organization.members, whole: organization.seats })}
          <ShareBar part={organization.members} whole={organization.seats} />
        </dd>
        <dt className="text-muted-foreground">{t("start")}</dt>
        <dd className="text-right tabular-nums">{format.date(organization.membershipStart)}</dd>
        <dt className="text-muted-foreground">{t("lastDay")}</dt>
        <dd className="text-right tabular-nums">
          {organization.membershipEnd ? format.date(organization.membershipEnd) : t("openEnded")}
        </dd>
        <dt className="text-muted-foreground">{t("lastActive")}</dt>
        <dd className="text-right">
          <LastActive on={organization.lastActiveOn} />
        </dd>
      </dl>
      {organization.state === "ended" ? null : (
        <Button
          variant="outline"
          size="sm"
          className="mt-4 w-full"
          disabled={update.isPending}
          onClick={togglePaused}
        >
          {t(paused ? "resume" : "pause")}
        </Button>
      )}
      {editing ? <MembershipDialog organization={organization} onClose={() => setEditing(false)} /> : null}
    </Section>
  );
}

function NotesSection({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  const tc = useT(common);
  const errorMessage = useErrorMessage();
  const update = useUpdateOrganization(organization.id);
  const [draft, setDraft] = useState<string | null>(null);
  const save = () =>
    update.mutate(
      { notes: draft?.trim() || null },
      {
        onSuccess: () => {
          setDraft(null);
          toast.success(tc("saved"));
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <Section
      title={t("notes")}
      description={t("notesHint")}
      action={
        draft === null ? (
          <Button
            variant="outline"
            size="sm"
            aria-label={t("editNotes")}
            onClick={() => setDraft(organization.notes ?? "")}
          >
            <Pencil aria-hidden />
            {tc("edit")}
          </Button>
        ) : null
      }
    >
      {draft === null ? (
        organization.notes ? (
          <p className="text-sm leading-relaxed wrap-break-word whitespace-pre-wrap">{organization.notes}</p>
        ) : (
          <p className="text-muted-foreground text-sm">{t("noNotes")}</p>
        )
      ) : (
        <div className="grid gap-3">
          <TextAreaField
            label={<span className="sr-only">{t("notes")}</span>}
            autoFocus
            rows={6}
            maxLength={5000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={update.isPending} onClick={save}>
              {update.isPending ? <Spinner /> : null}
              {tc("save")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              {tc("cancel")}
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}

function ThreadsSection({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  if (organization.threads.length === 0)
    return (
      <Section title={t("threads")}>
        <p className="text-muted-foreground text-sm">{t("noThreads")}</p>
      </Section>
    );
  return (
    <Section title={t("threads")} flush>
      <ul>
        {organization.threads.map((thread) => (
          <li
            key={thread.id}
            className="hover:bg-muted/40 relative flex items-start justify-between gap-3 border-b px-4 py-3 text-sm last:border-b-0"
          >
            <div className="min-w-0">
              <Link
                to={`/support/${thread.id}`}
                className="font-medium wrap-break-word underline-offset-4 after:absolute after:inset-0 hover:underline"
              >
                {thread.subject}
              </Link>
              <p className="text-muted-foreground text-xs">
                <Moment iso={thread.updatedAt} />
              </p>
            </div>
            <StatusBadge tone={thread.status === "open" ? "warn" : "quiet"}>
              {t(thread.status === "open" ? "threadOpen" : "threadClosed")}
            </StatusBadge>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Organization({ organization }: { organization: OrganizationDetail }) {
  const t = useT(messages);
  const format = useFormatter();
  const superadmin = useIsSuperadmin();
  const [deleting, setDeleting] = useState(false);
  const { state, membershipEnd } = organization;
  return (
    <>
      <PageHeader
        title={<span className="whitespace-normal">{organization.name}</span>}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <OrganizationStateBadge state={state} />
            <span>
              {t("since", { date: format.date(organization.membershipStart) })}
              {membershipEnd ? `, ${t("until", { date: format.date(membershipEnd) })}` : null}
            </span>
          </span>
        }
      />
      {state === "active" ? null : (
        <Alert>
          <AlertDescription>{t(state === "paused" ? "pausedText" : "endedText")}</AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-6">
          <PeopleSection organization={organization} />
          <ScoresSection organization={organization} />
          <RoundsSection organization={organization} />
          <RunsSection organization={organization} />
        </div>
        <div className="grid min-w-0 gap-6 max-xl:-order-1 max-xl:md:grid-cols-2">
          <MembershipSection organization={organization} />
          <NotesSection organization={organization} />
          <ThreadsSection organization={organization} />
        </div>
      </div>
      {superadmin ? (
        <div className="border-t pt-6">
          <Button variant="outline" className="text-destructive" onClick={() => setDeleting(true)}>
            {t("delete")}
          </Button>
          {deleting ? <DeleteDialog organization={organization} onClose={() => setDeleting(false)} /> : null}
        </div>
      ) : null}
    </>
  );
}

export function OrganizationPage({ id }: { id: string }) {
  const organization = useQuery(organizationQuery(id));
  return (
    <Page>
      <Loaded query={organization}>{(data) => <Organization organization={data} />}</Loaded>
    </Page>
  );
}
