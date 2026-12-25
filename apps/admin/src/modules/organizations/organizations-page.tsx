import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Building2, Plus } from "lucide-react";
import type { OrganizationRow } from "@membership/shared/api/admin";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Pager } from "@meldgrove/ui/pager";
import { EmptyState } from "@meldgrove/ui/states";
import { DataTable, ROW_LINK, type Column } from "@/components/data-table";
import { FilterBar, FilterSelect, SearchField } from "@/components/filters";
import { Loaded } from "@/components/load-error";
import { ShareBar } from "@/components/share-bar";
import { LastActive, OrganizationStateBadge } from "@/components/status";
import { PAGE_SIZE, withFilters } from "@/lib/search";
import { common } from "@/lib/texts";
import { useOrganizations } from "./api";
import { CreateDialog } from "./create-dialog";
import { ORGANIZATION_STATES, type OrganizationSearch } from "./filters";
import { messages } from "./messages";

function useColumns(): Column<OrganizationRow>[] {
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  return [
    {
      key: "name",
      header: tc("name"),
      narrow: "title",
      cell: (row) => (
        <Link to={`/organizations/${row.id}`} className={ROW_LINK}>
          {row.name}
        </Link>
      ),
    },
    {
      key: "state",
      header: tc("status"),
      narrow: "corner",
      cell: (row) => <OrganizationStateBadge state={row.state} />,
    },
    {
      key: "seats",
      header: t("seatsUsed"),
      cell: (row) => (
        <span className="tabular-nums">
          {tc("of", { part: format.number(row.members), whole: format.number(row.seats) })}
          {row.invited > 0 ? (
            <span className="text-muted-foreground"> · {t("invitedCount", { count: row.invited })}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "active",
      header: t("lastActive"),
      cell: (row) => <LastActive on={row.lastActiveOn} />,
    },
    {
      key: "round",
      header: t("round"),
      cell: ({ round }) =>
        round ? (
          <span className="inline-grid gap-1 tabular-nums">
            <span>
              {t("roundCell", round)}
              {round.status === "open" ? (
                <span className="text-muted-foreground"> · {t("roundOpen")}</span>
              ) : null}
            </span>
            <ShareBar part={round.respondents} whole={round.invited} className="max-w-40 max-sm:hidden" />
          </span>
        ) : (
          <span className="text-muted-foreground">{t("noRound")}</span>
        ),
    },
    {
      key: "end",
      header: t("end"),
      cell: (row) =>
        row.membershipEnd ? (
          <span className="tabular-nums">{format.date(row.membershipEnd)}</span>
        ) : (
          <span className="text-muted-foreground">{t("openEnded")}</span>
        ),
    },
  ];
}

export function OrganizationsPage(props: {
  search: OrganizationSearch;
  onSearch: (search: OrganizationSearch) => void;
}) {
  const { search, onSearch } = props;
  const t = useT(messages);
  const tc = useT(common);
  const [creating, setCreating] = useState(false);
  const organizations = useOrganizations(search);
  const columns = useColumns();
  const create = (
    <Button onClick={() => setCreating(true)}>
      <Plus aria-hidden />
      {t("create")}
    </Button>
  );
  return (
    <Page>
      <PageHeader title={t("title")} description={t("description")} actions={create} />
      <FilterBar>
        <SearchField
          label={t("search")}
          value={search.q}
          onChange={(q) => onSearch(withFilters(search, { q }))}
        />
        <FilterSelect
          label={t("state")}
          all={t("allStates")}
          value={search.state}
          options={ORGANIZATION_STATES.map((state) => ({ value: state, label: tc(state) }))}
          onChange={(state) => onSearch(withFilters(search, { state }))}
        />
      </FilterBar>
      <Loaded query={organizations}>
        {(page) =>
          page.items.length > 0 ? (
            <>
              <Card className="overflow-hidden py-0">
                <DataTable label={t("title")} columns={columns} rows={page.items} rowKey={(row) => row.id} />
              </Card>
              {page.total > PAGE_SIZE ? (
                <Pager
                  page={search.page ?? 1}
                  pageSize={PAGE_SIZE}
                  total={page.total}
                  onPage={(next) => onSearch({ ...search, page: next > 1 ? next : undefined })}
                />
              ) : null}
            </>
          ) : search.q || search.state || search.page ? (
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
            <EmptyState icon={<Building2 />} title={t("empty")} description={t("emptyText")} />
          )
        }
      </Loaded>
      {creating ? <CreateDialog onClose={() => setCreating(false)} /> : null}
    </Page>
  );
}
