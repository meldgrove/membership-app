import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ScrollText } from "lucide-react";
import { LOG_CATEGORIES, type LogEntry } from "@membership/shared/api/admin";
import type { Page as PageOf } from "@membership/shared/api/common";
import { api } from "@membership/client/api";
import { useFormatter } from "@membership/client/format";
import { defineMessages, useLocale, useLocalized, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Pager } from "@meldgrove/ui/pager";
import { EmptyState } from "@meldgrove/ui/states";
import { DataTable, type Column } from "@/components/data-table";
import { DateFilter, FilterBar, FilterSelect, SearchField } from "@/components/filters";
import { Loaded } from "@/components/load-error";
import { PAGE_SIZE, pageRange, withFilters } from "@/lib/search";
import { common } from "@/lib/texts";
import { useOrganizationNames } from "@/modules/organizations/api";
import type { LogSearch } from "./filters";
import { LOG_CATEGORY_LABELS, logText } from "./text";

const messages = defineMessages({
  de: {
    title: "Protokoll",
    description: "Wer was wann getan hat. Antworten und Texte von Nachrichten stehen nie darin.",
    search: "Name oder Stichwort suchen",
    category: "Bereich",
    allCategories: "Alle Bereiche",
    allOrganizations: "Alle Organisationen",
    from: "Von",
    to: "Bis",
    when: "Wann",
    what: "Was",
    empty: "Noch keine Einträge",
    emptyText: "Hier erscheint, was in beiden Apps passiert.",
  },
  en: {
    title: "Log",
    description: "Who did what and when. It never holds answers or the text of messages.",
    search: "Search name or keyword",
    category: "Category",
    allCategories: "All categories",
    allOrganizations: "All organizations",
    from: "From",
    to: "To",
    when: "When",
    what: "What",
    empty: "No entries yet",
    emptyText: "What happens in both apps shows up here.",
  },
});

export function LogPage(props: { search: LogSearch; onSearch: (search: LogSearch) => void }) {
  const { search, onSearch } = props;
  const t = useT(messages);
  const tc = useT(common);
  const locale = useLocale();
  const localized = useLocalized();
  const format = useFormatter();
  const organizations = useOrganizationNames().data ?? [];
  const { page, ...filters } = search;
  const query = { ...filters, ...pageRange(page) };
  const log = useQuery({
    queryKey: ["log", query],
    queryFn: ({ signal }) => api.get<PageOf<LogEntry>>("/log", query, { signal }),
    placeholderData: keepPreviousData,
  });
  const columns: Column<LogEntry>[] = [
    {
      key: "when",
      header: t("when"),
      narrow: "plain",
      className: "text-muted-foreground tabular-nums max-sm:text-xs @xl:w-px @xl:whitespace-nowrap",
      cell: (entry) => (
        <time dateTime={entry.at} title={format.relative(entry.at)}>
          {format.dateTime(entry.at)}
        </time>
      ),
    },
    {
      key: "what",
      header: t("what"),
      narrow: "plain",
      cell: (entry) => <span className="wrap-break-word">{logText(entry, locale)}</span>,
    },
    {
      key: "organization",
      header: tc("organization"),
      narrow: "plain",
      cell: (entry) =>
        entry.organization ? (
          <Link
            to={`/organizations/${entry.organization.id}`}
            className="text-muted-foreground underline-offset-4 hover:underline"
          >
            {entry.organization.name}
          </Link>
        ) : null,
    },
    {
      key: "category",
      header: t("category"),
      narrow: "hide",
      className: "text-muted-foreground whitespace-nowrap",
      cell: (entry) => localized(LOG_CATEGORY_LABELS[entry.category]),
    },
  ];
  return (
    <Page>
      <PageHeader title={t("title")} description={t("description")} />
      <FilterBar>
        <SearchField
          label={t("search")}
          value={search.q}
          onChange={(q) => onSearch(withFilters(search, { q }))}
        />
        <FilterSelect
          label={t("category")}
          all={t("allCategories")}
          value={search.category}
          options={LOG_CATEGORIES.map((category) => ({
            value: category,
            label: localized(LOG_CATEGORY_LABELS[category]),
          }))}
          onChange={(category) => onSearch(withFilters(search, { category }))}
        />
        <FilterSelect
          label={tc("organization")}
          all={t("allOrganizations")}
          value={search.organizationId}
          options={organizations}
          onChange={(organizationId) => onSearch(withFilters(search, { organizationId }))}
        />
        <DateFilter
          label={t("from")}
          value={search.from}
          onChange={(from) => onSearch(withFilters(search, { from }))}
        />
        <DateFilter
          label={t("to")}
          value={search.to}
          onChange={(to) => onSearch(withFilters(search, { to }))}
        />
      </FilterBar>
      <Loaded query={log}>
        {(data) =>
          data.items.length > 0 ? (
            <>
              <Card className="overflow-hidden py-0">
                <DataTable label={t("title")} columns={columns} rows={data.items} rowKey={(row) => row.id} />
              </Card>
              {data.total > PAGE_SIZE ? (
                <Pager
                  page={page ?? 1}
                  pageSize={PAGE_SIZE}
                  total={data.total}
                  onPage={(next) => onSearch({ ...search, page: next > 1 ? next : undefined })}
                />
              ) : null}
            </>
          ) : Object.values(search).some(Boolean) ? (
            <EmptyState
              title={tc("noMatches")}
              description={tc("noMatchesText")}
              action={
                <Button variant="outline" onClick={() => onSearch({})}>
                  {tc("clearFilters")}
                </Button>
              }
            />
          ) : (
            <EmptyState icon={<ScrollText />} title={t("empty")} description={t("emptyText")} />
          )
        }
      </Loaded>
    </Page>
  );
}
