import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupportMessage, SupportThreadDetail } from "@membership/shared/api/member";
import { Badge } from "@meldgrove/ui/badge";
import { Button } from "@meldgrove/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@meldgrove/ui/field";
import { Spinner } from "@meldgrove/ui/spinner";
import { Textarea } from "@meldgrove/ui/textarea";
import { cn } from "@meldgrove/ui/utils";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { useMay } from "@/app/me";
import { AppPage } from "@/app/page";
import { QueryView } from "@/components/parts";
import { focusField } from "@/lib/focus-field";
import { supportQuery, threadQuery, useNewMessage } from "./api";
import { messages } from "./messages";
import { threadRoute } from "./routes";

function MessageBubble({ message }: { message: SupportMessage }) {
  const t = useT(messages);
  const format = useFormatter();
  const mine = message.from === "member";
  return (
    <li className={cn("flex max-w-[85%] flex-col gap-1", mine ? "items-end self-end" : "items-start")}>
      <p className="text-muted-foreground px-1 text-xs">
        <span className="text-foreground font-medium">
          {mine ? t("you") : `${message.author}, ${t("team")}`}
        </span>{" "}
        <time dateTime={message.createdAt}>{format.dateTime(message.createdAt)}</time>
      </p>
      <p
        className={cn(
          "max-w-full rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap",
          mine ? "bg-secondary rounded-tr-sm" : "rounded-tl-sm border",
        )}
      >
        {message.body}
      </p>
    </li>
  );
}

function ReplyForm({ thread }: { thread: SupportThreadDetail }) {
  const t = useT(messages);
  const message = useErrorMessage();
  const send = useNewMessage(thread.id);
  const [body, setBody] = useState("");
  const [missing, setMissing] = useState(false);
  const error = missing ? t("bodyMissing") : send.isError ? message(send.error) : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMissing(!body.trim());
    if (!body.trim()) focusField("reply");
    else send.mutate(body.trim(), { onSuccess: () => setBody("") });
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-3 border-t pt-6">
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor="reply">{t("reply")}</FieldLabel>
        <Textarea
          id="reply"
          className="min-h-28"
          maxLength={5000}
          value={body}
          aria-invalid={Boolean(error)}
          aria-describedby="reply-hint reply-error"
          onChange={(event) => {
            setBody(event.target.value);
            setMissing(false);
          }}
        />
        {thread.status === "closed" ? (
          <FieldDescription id="reply-hint">{t("closedNote")}</FieldDescription>
        ) : null}
        <FieldError id="reply-error">{error}</FieldError>
      </Field>
      <Button type="submit" className="w-full sm:w-fit" disabled={send.isPending}>
        {send.isPending ? <Spinner /> : null}
        {t("replySend")}
      </Button>
    </form>
  );
}

function ThreadView({ thread }: { thread: SupportThreadDetail }) {
  const t = useT(messages);
  const may = useMay();
  const client = useQueryClient();
  // Loading it marked it as read: refresh the count in the sidebar.
  useEffect(() => {
    void client.invalidateQueries({ queryKey: supportQuery.queryKey, exact: true });
  }, [client, thread.updatedAt]);
  return (
    <AppPage
      narrow
      title={thread.subject}
      heading={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2 break-words">
          {thread.subject}
          <Badge variant="outline">{t(thread.status)}</Badge>
        </span>
      }
      parents={[{ label: t("title"), href: "/support" }]}
    >
      <ul aria-label={t("conversation")} className="flex flex-col gap-5">
        {thread.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
      </ul>
      {may.change ? <ReplyForm thread={thread} /> : null}
    </AppPage>
  );
}

export function ThreadPage() {
  const { id } = threadRoute.useParams();
  const query = useQuery(threadQuery(id));
  return <QueryView query={query}>{(thread) => <ThreadView thread={thread} />}</QueryView>;
}
