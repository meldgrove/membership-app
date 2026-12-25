import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, LifeBuoy, MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";
import type { SupportThread } from "@membership/shared/api/member";
import { Badge } from "@meldgrove/ui/badge";
import { Button } from "@meldgrove/ui/button";
import { Field, FieldError, FieldLabel } from "@meldgrove/ui/field";
import { Input } from "@meldgrove/ui/input";
import { EmptyState } from "@meldgrove/ui/states";
import { Textarea } from "@meldgrove/ui/textarea";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { useMay } from "@/app/me";
import { AppPage } from "@/app/page";
import { FormDialog } from "@/components/form-dialog";
import { QueryView } from "@/components/parts";
import { focusField } from "@/lib/focus-field";
import { supportQuery, useNewThread } from "./api";
import { messages } from "./messages";

function NewThreadDialog({ onClose }: { onClose: () => void }) {
  const t = useT(messages);
  const message = useErrorMessage();
  const navigate = useNavigate();
  const create = useNewThread();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [checked, setChecked] = useState(false);
  const subjectMissing = checked && !subject.trim();
  const bodyMissing = checked && !body.trim();

  const submit = () => {
    setChecked(true);
    if (!subject.trim() || !body.trim()) return focusField(subject.trim() ? "body" : "subject");
    create.mutate(
      { subject: subject.trim(), body: body.trim() },
      {
        onSuccess: (thread) => {
          toast.success(t("sent"));
          void navigate({ to: `/support/${thread.id}` });
        },
      },
    );
  };

  return (
    <FormDialog
      title={t("new")}
      description={t("newText")}
      submitLabel={t("send")}
      pending={create.isPending}
      error={create.isError ? message(create.error) : null}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field data-invalid={subjectMissing}>
        <FieldLabel htmlFor="subject">{t("subject")}</FieldLabel>
        <Input
          id="subject"
          maxLength={150}
          value={subject}
          aria-invalid={subjectMissing}
          aria-describedby="subject-error"
          onChange={(event) => setSubject(event.target.value)}
        />
        <FieldError id="subject-error">{subjectMissing ? t("subjectMissing") : null}</FieldError>
      </Field>
      <Field data-invalid={bodyMissing}>
        <FieldLabel htmlFor="body">{t("body")}</FieldLabel>
        <Textarea
          id="body"
          rows={6}
          maxLength={5000}
          className="max-h-72 min-h-32"
          value={body}
          aria-invalid={bodyMissing}
          aria-describedby="body-error"
          onChange={(event) => setBody(event.target.value)}
        />
        <FieldError id="body-error">{bodyMissing ? t("bodyMissing") : null}</FieldError>
      </Field>
    </FormDialog>
  );
}

function ThreadRow({ thread }: { thread: SupportThread }) {
  const t = useT(messages);
  const format = useFormatter();
  return (
    <li className="hover:bg-muted/50 has-focus-visible:ring-ring/50 relative flex items-center gap-4 px-4 py-3.5 transition-colors first:rounded-t-lg last:rounded-b-lg has-focus-visible:ring-[3px]">
      <div className="min-w-0 flex-1 space-y-0.5">
        <Link
          to={`/support/${thread.id}`}
          className={`text-sm break-words outline-none after:absolute after:inset-0 ${thread.unread ? "font-semibold" : "font-medium"}`}
        >
          {thread.subject}
        </Link>
        <p className="text-muted-foreground text-xs">
          {t("updated", { when: format.relative(thread.updatedAt) })}
        </p>
      </div>
      {thread.unread ? <Badge>{t("unread")}</Badge> : <Badge variant="outline">{t(thread.status)}</Badge>}
      <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </li>
  );
}

export function SupportPage() {
  const t = useT(messages);
  const may = useMay();
  const query = useQuery(supportQuery);
  const [writing, setWriting] = useState(false);
  const button = may.change ? (
    <Button onClick={() => setWriting(true)}>
      <MessageSquarePlus />
      {t("new")}
    </Button>
  ) : null;
  const empty = query.data?.threads.length === 0;
  return (
    <AppPage narrow title={t("title")} description={t("description")} actions={empty ? null : button}>
      <QueryView query={query}>
        {({ threads }) =>
          threads.length === 0 ? (
            <EmptyState
              icon={<LifeBuoy />}
              title={t("emptyTitle")}
              description={may.change ? t("emptyText") : undefined}
              action={button}
            />
          ) : (
            <ul className="divide-y rounded-lg border">
              {threads.map((thread) => (
                <ThreadRow key={thread.id} thread={thread} />
              ))}
            </ul>
          )
        }
      </QueryView>
      {writing ? <NewThreadDialog onClose={() => setWriting(false)} /> : null}
    </AppPage>
  );
}
