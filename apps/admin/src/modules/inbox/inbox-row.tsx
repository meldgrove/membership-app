import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlarmClock,
  CalendarClock,
  Check,
  FlaskConical,
  MailWarning,
  MessageSquare,
  RotateCcw,
  UserPlus,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { de, enGB } from "react-day-picker/locale";
import type { InboxItem, InboxType } from "@membership/shared/api/admin";
import { useFormatter } from "@membership/client/format";
import { useLocale, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Calendar } from "@meldgrove/ui/calendar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@meldgrove/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@meldgrove/ui/popover";
import { Separator } from "@meldgrove/ui/separator";
import { cn } from "@meldgrove/ui/utils";
import { Moment } from "@/components/status";
import { useMe } from "@/hooks/use-me";
import { addDays, isoDate, parseDate } from "@/lib/dates";
import { useAdminNames, type InboxChange } from "./api";
import { messages } from "./messages";
import { snoozeDates } from "./snooze";
import { inboxText, inboxTypeMessages } from "./text";

const ICONS: Record<InboxType, LucideIcon> = {
  message: MessageSquare,
  invitation_unanswered: UserPlus,
  low_participation: UsersRound,
  experiment_stuck: FlaskConical,
  membership_ending: CalendarClock,
  email_failed: MailWarning,
};

export function InboxIcon({ type }: { type: InboxType }) {
  const t = useT(inboxTypeMessages);
  const Icon = ICONS[type];
  return (
    <span
      title={t(type)}
      className="bg-muted text-muted-foreground mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg"
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{t(type)}</span>
    </span>
  );
}

function SnoozeButton(props: { onSnooze: (until: string) => void }) {
  const t = useT(messages);
  const format = useFormatter();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const { tomorrow, nextWeek } = snoozeDates();
  const choose = (until: string) => {
    setOpen(false);
    props.onSnooze(until);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <AlarmClock aria-hidden />
          {t("snooze")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-68 p-2" aria-label={t("snoozeUntil")}>
        {[
          { label: t("tomorrow"), date: tomorrow },
          { label: t("nextWeek"), date: nextWeek },
        ].map((choice) => (
          <Button
            key={choice.label}
            variant="ghost"
            size="sm"
            className="w-full justify-between"
            onClick={() => choose(choice.date)}
          >
            {choice.label}
            <span className="text-muted-foreground font-normal tabular-nums">{format.date(choice.date)}</span>
          </Button>
        ))}
        <Separator className="my-2" />
        <Calendar
          mode="single"
          className="p-1"
          classNames={{ root: "w-full" }}
          locale={locale === "de" ? de : enGB}
          disabled={{ before: addDays(new Date(), 1) }}
          defaultMonth={parseDate(tomorrow)}
          onSelect={(date) => date && choose(isoDate(date))}
        />
      </PopoverContent>
    </Popover>
  );
}

function AssignButton(props: { item: InboxItem; onAssign: (id: string | null) => void }) {
  const t = useT(messages);
  const me = useMe();
  const names = useAdminNames().data ?? [];
  const { assignee } = props.item;
  const label = assignee ? (assignee.id === me.id ? t("me") : assignee.name) : t("assign");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn("max-w-44 min-w-0 shrink max-@3xl:mr-auto", !assignee && "text-muted-foreground")}
          aria-label={assignee ? t("assignedTo", { name: label }) : t("assign")}
        >
          <UserRound aria-hidden />
          <span className="truncate">{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {assignee?.id !== me.id ? (
          <>
            <DropdownMenuItem onSelect={() => props.onAssign(me.id)}>{t("toMe")}</DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuRadioGroup value={assignee?.id ?? ""} onValueChange={(id) => props.onAssign(id || null)}>
          {names.map((admin) => (
            <DropdownMenuRadioItem key={admin.id} value={admin.id}>
              {admin.name}
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuRadioItem value="">{t("toNobody")}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function When({ item }: { item: InboxItem }) {
  const t = useT(messages);
  const format = useFormatter();
  if (item.status === "snoozed" && item.snoozedUntil)
    return <>{t("back", { date: format.date(item.snoozedUntil) })}</>;
  if (item.status === "done" && item.doneAt) {
    const when = format.relative(item.doneAt);
    return <>{item.doneBy ? t("doneBy", { name: item.doneBy, when }) : t("settled", { when })}</>;
  }
  return <Moment iso={item.createdAt} />;
}

export function InboxRow(props: { item: InboxItem; onChange: (change: InboxChange) => void }) {
  const { item, onChange } = props;
  const t = useT(messages);
  const text = inboxText(item, useLocale());
  const open = item.status === "open";
  return (
    <li
      data-inbox-item
      className="@container border-b last:border-b-0 focus-within:bg-muted/30 hover:bg-muted/30"
    >
      <div className="flex flex-col gap-3 px-4 py-3 @3xl:flex-row @3xl:items-center @3xl:gap-6">
        <div className="flex min-w-0 flex-1 gap-3">
          <InboxIcon type={item.type} />
          <div className="min-w-0 space-y-0.5 text-sm">
            <Link
              to={item.href}
              className="focus-visible:ring-ring/50 rounded-sm font-medium wrap-break-word underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
            >
              {text.what}
            </Link>
            {text.detail ? (
              <p className="text-muted-foreground line-clamp-2 wrap-break-word">{text.detail}</p>
            ) : null}
            <p className="text-muted-foreground">
              <When item={item} />
              {open ? ` · ${text.todo}` : null}
            </p>
          </div>
        </div>
        <div className="-ml-2.5 flex shrink-0 items-center gap-2 @3xl:ml-0 @3xl:justify-end">
          {item.status === "done" ? null : (
            <AssignButton item={item} onAssign={(assigneeId) => onChange({ assigneeId })} />
          )}
          {open ? <SnoozeButton onSnooze={(until) => onChange({ status: "snoozed", until })} /> : null}
          {open ? null : (
            <Button variant="outline" size="sm" onClick={() => onChange({ status: "open" })}>
              <RotateCcw aria-hidden />
              {t("reopen")}
            </Button>
          )}
          {item.status === "done" ? null : (
            <Button variant="outline" size="sm" onClick={() => onChange({ status: "done" })}>
              <Check aria-hidden />
              {t("markDone")}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
