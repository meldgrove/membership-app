import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, CircleCheck } from "lucide-react";
import type { Home, Task } from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { cn } from "@meldgrove/ui/utils";
import { useFormatter } from "@membership/client/format";
import { useLocalized, useT } from "@membership/client/i18n";
import { Section } from "@/components/parts";
import { messages } from "./messages";

function useTaskText() {
  const t = useT(messages);
  const localized = useLocalized();
  const format = useFormatter();
  return (task: Task) => {
    const started = task.type === "answer" && task.progress && task.progress.done > 0 ? task.progress : null;
    return {
      title: t(task.type, { subject: task.subject ? localized(task.subject) : "" }),
      text: started ? t("answer_progress", started) : t(`${task.type}_text`, task.progress ?? {}),
      action: started ? t("answer_continue") : t(`${task.type}_action`),
      due: task.dueOn ? t(task.overdue ? "overdue" : "due", { date: format.date(task.dueOn) }) : null,
    };
  };
}

const Due = ({ task, text }: { task: Task; text: string | null }) =>
  text ? (
    <span
      className={cn(
        "text-sm whitespace-nowrap",
        task.overdue ? "text-destructive font-medium" : "text-muted-foreground",
      )}
    >
      {text}
    </span>
  ) : null;

/** What to do next: the first task with its button, the others as a list. */
export function TasksSection({ home }: { home: Home }) {
  const t = useT(messages);
  const format = useFormatter();
  const describe = useTaskText();
  const [first, ...others] = home.tasks;
  if (!first)
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-sm">
        <CircleCheck className="size-4 shrink-0" aria-hidden />
        {home.nextRoundOn ? t("nothingRound", { date: format.date(home.nextRoundOn) }) : t("nothing")}
      </p>
    );
  const main = describe(first);
  return (
    <Section title={t("next")}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="space-y-1">
          <p className="text-xl font-semibold tracking-tight text-balance">{main.title}</p>
          <p className="text-muted-foreground text-sm text-pretty">
            {main.text} <Due task={first} text={main.due && `(${main.due})`} />
          </p>
        </div>
        <Button asChild size="lg" className="shrink-0">
          <Link to={first.href}>
            {main.action}
            <ArrowRight />
          </Link>
        </Button>
      </div>
      {others.length > 0 ? (
        <ul className="mt-6 -mb-3 divide-y border-t">
          {others.map((task) => {
            const text = describe(task);
            return (
              <li key={task.id} className="group relative flex items-center gap-4 py-3">
                <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                  <Link
                    to={task.href}
                    className="focus-visible:after:ring-ring/50 text-sm font-medium outline-none group-hover:underline after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-[3px] underline-offset-4"
                  >
                    {text.title}
                  </Link>
                  <p className="text-muted-foreground text-sm empty:hidden">
                    <Due task={task} text={text.due} />
                  </p>
                </div>
                <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
              </li>
            );
          })}
        </ul>
      ) : null}
    </Section>
  );
}
