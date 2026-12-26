import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { newMessageSchema } from "@membership/shared/api/member";
import type { AdminThread } from "@membership/shared/api/admin";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { defineMessages, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { Kbd } from "@meldgrove/ui/kbd";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Spinner } from "@meldgrove/ui/spinner";
import { cn } from "@meldgrove/ui/utils";
import { TextAreaField } from "@/components/form-fields";
import { Loaded } from "@/components/load-error";
import { StatusBadge } from "@/components/status";
import { useFormErrors } from "@/lib/form";
import { threadQuery, useReply, useSetThreadStatus } from "./api";

const messages = defineMessages({
  de: {
    someone: "Eine Person, die nicht mehr da ist",
    open: "Offen",
    closed: "Abgeschlossen",
    close: "Abschließen",
    reopen: "Wieder öffnen",
    reply: "Deine Antwort",
    replyHint: "Geht per E-Mail an {person} und steht in der Twinebrook-App.",
    replyHintGeneric: "Steht in der Twinebrook-App.",
    send: "Antwort senden",
    ctrl: "Strg",
    sent: "Antwort gesendet",
    nowClosed: "Abgeschlossen",
    nowOpen: "Wieder geöffnet",
    history: "Verlauf",
    team: "Team",
    closedHint: "Dieses Gespräch ist abgeschlossen. Du kannst trotzdem noch antworten.",
  },
  en: {
    someone: "Someone who has left",
    open: "Open",
    closed: "Closed",
    close: "Close",
    reopen: "Reopen",
    reply: "Your reply",
    replyHint: "{person} gets it by email and in the Twinebrook app.",
    replyHintGeneric: "Shows in the Twinebrook app.",
    send: "Send reply",
    ctrl: "Ctrl",
    sent: "Reply sent",
    nowClosed: "Closed",
    nowOpen: "Open again",
    history: "Conversation",
    team: "Team",
    closedHint: "This conversation is closed. You can still reply.",
  },
});

function ReplyForm({ thread }: { thread: AdminThread }) {
  const t = useT(messages);
  const [body, setBody] = useState("");
  const errors = useFormErrors();
  const reply = useReply(thread.id);
  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (reply.isPending) return;
    const input = errors.check(newMessageSchema, { body });
    if (!input) return;
    reply.mutate(input.body, {
      onSuccess: () => {
        setBody("");
        toast.success(t("sent"));
      },
      onError: (error) => errors.fail(error),
    });
  };
  const sendByKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    send();
  };
  return (
    <form noValidate onSubmit={send} className="grid gap-3">
      <TextAreaField
        label={t("reply")}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={sendByKey}
        rows={5}
        className="min-h-28"
        error={errors.fields.body ?? errors.form}
        hint={
          thread.person
            ? t("replyHint", { person: thread.person.name || thread.person.email })
            : t("replyHintGeneric")
        }
      />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={reply.isPending}>
          {reply.isPending ? <Spinner /> : null}
          {t("send")}
        </Button>
        <span className="flex items-center gap-1 max-sm:hidden" aria-hidden="true">
          <Kbd>{t("ctrl")}</Kbd>
          <Kbd>Enter</Kbd>
        </span>
      </div>
    </form>
  );
}

function Thread({ thread }: { thread: AdminThread }) {
  const t = useT(messages);
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const setStatus = useSetThreadStatus(thread.id);
  const open = thread.status === "open";
  const person = thread.person ? thread.person.name || thread.person.email : t("someone");
  const change = () =>
    setStatus.mutate(open ? "closed" : "open", {
      onSuccess: () => toast.success(t(open ? "nowClosed" : "nowOpen")),
      onError: (error) => toast.error(errorMessage(error)),
    });
  return (
    <>
      <PageHeader
        title={<span className="whitespace-normal">{thread.subject}</span>}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StatusBadge tone={open ? "warn" : "quiet"}>{t(open ? "open" : "closed")}</StatusBadge>
            {thread.person ? (
              <a
                href={`mailto:${thread.person.email}`}
                className="hover:underline"
                title={thread.person.email}
              >
                {person}
              </a>
            ) : (
              person
            )}
            {thread.organization ? (
              <Link
                to={`/organizations/${thread.organization.id}`}
                className="text-foreground underline underline-offset-4"
              >
                {thread.organization.name}
              </Link>
            ) : null}
          </span>
        }
        actions={
          <Button variant="outline" onClick={change} disabled={setStatus.isPending}>
            {t(open ? "close" : "reopen")}
          </Button>
        }
      />
      <ol aria-label={t("history")} className="grid gap-4">
        {thread.messages.map((message) => {
          const team = message.from === "admin";
          return (
            <li
              key={message.id}
              className={cn("flex flex-col gap-1", team ? "items-end pl-8" : "items-start pr-8")}
            >
              <p className="text-muted-foreground flex flex-wrap gap-x-2 px-1 text-xs">
                <span className="text-foreground font-medium">{message.author}</span>
                {team ? <span>{t("team")}</span> : null}
                <time dateTime={message.createdAt} title={format.relative(message.createdAt)}>
                  {format.dateTime(message.createdAt)}
                </time>
              </p>
              <Card
                className={cn(
                  "max-w-full px-4 py-3 text-sm leading-relaxed wrap-break-word whitespace-pre-wrap shadow-none",
                  team && "bg-muted border-transparent",
                )}
              >
                {message.body}
              </Card>
            </li>
          );
        })}
      </ol>
      {open ? null : <p className="text-muted-foreground text-sm">{t("closedHint")}</p>}
      <ReplyForm thread={thread} />
    </>
  );
}

export function ThreadPage({ id }: { id: string }) {
  const thread = useQuery(threadQuery(id));
  return (
    <Page className="max-w-3xl">
      <Loaded query={thread}>{(data) => <Thread thread={data} />}</Loaded>
    </Page>
  );
}
