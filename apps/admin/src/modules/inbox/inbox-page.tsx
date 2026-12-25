import { useEffect, useRef } from "react";
import { AlarmClock, CircleCheckBig, Coffee } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { INBOX_STATUSES, INBOX_TYPES, type InboxItem, type InboxStatus } from "@membership/shared/api/admin";
import { useT } from "@membership/client/i18n";
import { useFormatter } from "@membership/client/format";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Pager } from "@meldgrove/ui/pager";
import { EmptyState } from "@meldgrove/ui/states";
import { Tabs, TabsList, TabsTrigger } from "@meldgrove/ui/tabs";
import { Toggle } from "@meldgrove/ui/toggle";
import { FilterBar, FilterSelect } from "@/components/filters";
import { Loaded } from "@/components/load-error";
import { PAGE_SIZE, withFilters } from "@/lib/search";
import { common } from "@/lib/texts";
import { useChangeItem, useInbox, type InboxChange } from "./api";
import type { InboxSearch } from "./filters";
import { InboxRow } from "./inbox-row";
import { messages } from "./messages";
import { inboxTypeMessages } from "./text";

function EmptyInbox(props: { status: InboxStatus }) {
  const t = useT(messages);
  if (props.status === "open")
    return <EmptyState icon={<Coffee />} title={t("emptyOpen")} description={t("emptyOpenText")} />;
  const icon = props.status === "snoozed" ? <AlarmClock /> : <CircleCheckBig />;
  return (
    <EmptyState
      icon={icon}
      title={t(props.status === "snoozed" ? "emptySnoozed" : "emptyDone")}
      description={t(props.status === "snoozed" ? "emptySnoozedText" : "emptyDoneText")}
    />
  );
}

export function InboxPage(props: { search: InboxSearch; onSearch: (search: InboxSearch) => void }) {
  const { search, onSearch } = props;
  const t = useT(messages);
  const tc = useT(common);
  const typeLabel = useT(inboxTypeMessages);
  const format = useFormatter();
  const inbox = useInbox(search);
  const change = useChangeItem();
  const list = useRef<HTMLUListElement>(null);
  const status = search.status ?? "open";

  const leaving = useRef<number | null>(null);

  // A row that leaves the list takes the focus with it: go on with the one in its place.
  useEffect(() => {
    if (leaving.current === null) return;
    const rows = list.current?.querySelectorAll<HTMLElement>("[data-inbox-item] a") ?? [];
    rows[Math.min(leaving.current, rows.length - 1)]?.focus({ preventScroll: true });
    leaving.current = null;
  }, [inbox.data]);

  const changeItem = (item: InboxItem, next: InboxChange, index: number) => {
    if ("status" in next) leaving.current = index;
    change(item, next);
  };

  return (
    <Page>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          value={status}
          onValueChange={(value) =>
            onSearch({
              ...search,
              status: value === "open" ? undefined : (value as InboxStatus),
              page: undefined,
            })
          }
        >
          <TabsList aria-label={t("states")} className="max-sm:w-full">
            {INBOX_STATUSES.map((entry) => (
              // The list below is no tab panel, so there is nothing to point to.
              <TabsTrigger key={entry} value={entry} aria-controls={undefined} className="max-sm:px-1.5">
                {t(entry)}
                {inbox.data && entry !== "done" ? (
                  <span className="text-muted-foreground tabular-nums">
                    {format.number(inbox.data.counts[entry])}
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <FilterBar>
          <FilterSelect
            label={t("type")}
            all={t("allTypes")}
            value={search.type}
            options={INBOX_TYPES.map((type) => ({
              value: type,
              label:
                status === "open" && inbox.data
                  ? t("typeCount", { type: typeLabel(type), count: inbox.data.types[type] ?? 0 })
                  : typeLabel(type),
            }))}
            onChange={(type) => onSearch(withFilters(search, { type }))}
          />
          <Toggle
            variant="outline"
            pressed={search.mine ?? false}
            onPressedChange={(mine) => onSearch(withFilters(search, { mine: mine || undefined }))}
          >
            {t("mine")}
          </Toggle>
        </FilterBar>
      </div>
      <Loaded query={inbox}>
        {(data) =>
          data.items.length > 0 ? (
            <>
              <Card className="gap-0 overflow-hidden py-0">
                <ul ref={list}>
                  {data.items.map((item, index) => (
                    <InboxRow key={item.id} item={item} onChange={(next) => changeItem(item, next, index)} />
                  ))}
                </ul>
              </Card>
              {data.total > PAGE_SIZE ? (
                <Pager
                  page={search.page ?? 1}
                  pageSize={PAGE_SIZE}
                  total={data.total}
                  onPage={(page) => onSearch({ ...search, page: page > 1 ? page : undefined })}
                />
              ) : null}
            </>
          ) : search.type || search.mine || search.page ? (
            <EmptyState
              title={tc("noMatches")}
              description={tc("noMatchesText")}
              action={
                <Button variant="outline" asChild>
                  <Link to="/inbox" search={{ status: search.status }}>
                    {tc("clearFilters")}
                  </Link>
                </Button>
              }
            />
          ) : (
            <EmptyInbox status={status} />
          )
        }
      </Loaded>
    </Page>
  );
}
