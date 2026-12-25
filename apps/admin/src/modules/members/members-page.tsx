import { UsersRound } from "lucide-react";
import { MEMBER_ROLES } from "@membership/shared/roles";
import { useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Pager } from "@meldgrove/ui/pager";
import { EmptyState } from "@meldgrove/ui/states";
import { DataTable } from "@/components/data-table";
import { FilterBar, FilterSelect, SearchField } from "@/components/filters";
import { Loaded } from "@/components/load-error";
import { PAGE_SIZE, withFilters } from "@/lib/search";
import { common } from "@/lib/texts";
import { useOrganizationNames } from "@/modules/organizations/api";
import { useMembers } from "./api";
import { MEMBER_STATUSES, type MemberSearch } from "./filters";
import { useMemberColumns } from "./member-columns";
import { messages } from "./messages";

export function MembersPage(props: { search: MemberSearch; onSearch: (search: MemberSearch) => void }) {
  const { search, onSearch } = props;
  const t = useT(messages);
  const tc = useT(common);
  const members = useMembers(search);
  const organizations = useOrganizationNames().data ?? [];
  const columns = useMemberColumns({ organization: true });
  const filtered = search.q || search.organizationId || search.status || search.role || search.page;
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
          label={tc("organization")}
          all={t("allOrganizations")}
          className="col-span-2"
          value={search.organizationId}
          options={organizations}
          onChange={(organizationId) => onSearch(withFilters(search, { organizationId }))}
        />
        <FilterSelect
          label={tc("status")}
          all={t("anyStatus")}
          value={search.status}
          options={MEMBER_STATUSES.map((status) => ({ value: status, label: tc(status) }))}
          onChange={(status) => onSearch(withFilters(search, { status }))}
        />
        <FilterSelect
          label={tc("role")}
          all={t("anyRole")}
          value={search.role}
          options={MEMBER_ROLES.map((role) => ({ value: role, label: tc(role) }))}
          onChange={(role) => onSearch(withFilters(search, { role }))}
        />
      </FilterBar>
      <Loaded query={members}>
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
          ) : filtered ? (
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
            <EmptyState icon={<UsersRound />} title={t("empty")} description={t("emptyText")} />
          )
        }
      </Loaded>
    </Page>
  );
}
