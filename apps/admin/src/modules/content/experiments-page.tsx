import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FlaskConical, Plus } from "lucide-react";
import type { AdminExperiment } from "@membership/shared/api/admin";
import { DIMENSION_LABELS, DIMENSIONS } from "@membership/shared/dimensions";
import { useLocalized, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { EmptyState } from "@meldgrove/ui/states";
import { DataTable, ROW_LINK, type Column } from "@/components/data-table";
import { FilterBar, FilterSelect } from "@/components/filters";
import { Loaded } from "@/components/load-error";
import { StatusBadge } from "@/components/status";
import { common } from "@/lib/texts";
import { experimentsQuery } from "./api";
import { PUBLISHED_STATES, type ExperimentSearch } from "./filters";
import { experimentMessages as messages } from "./messages";

export function ExperimentsPage(props: {
  search: ExperimentSearch;
  onSearch: (search: ExperimentSearch) => void;
}) {
  const { search, onSearch } = props;
  const t = useT(messages);
  const tc = useT(common);
  const localized = useLocalized();
  const experiments = useQuery(experimentsQuery);
  const columns: Column<AdminExperiment>[] = [
    {
      key: "title",
      header: t("titleField"),
      narrow: "title",
      cell: (row) => (
        <Link to={`/content/experiments/${row.id}`} className={ROW_LINK}>
          {localized(row.title)}
        </Link>
      ),
    },
    {
      key: "status",
      header: tc("status"),
      narrow: "corner",
      cell: (row) => (
        <StatusBadge tone={row.published ? "good" : "quiet"}>
          {t(row.published ? "published" : "draft")}
        </StatusBadge>
      ),
    },
    {
      key: "dimension",
      header: t("dimension"),
      narrow: "hide",
      cell: (row) => localized(DIMENSION_LABELS[row.dimension]),
    },
    {
      key: "summary",
      header: t("basics"),
      narrow: "only",
      className: "text-muted-foreground",
      cell: (row) =>
        [
          localized(DIMENSION_LABELS[row.dimension]),
          t(row.effort),
          t("weeksCount", { count: row.weeks }),
          row.uses > 0 ? t("usedBy", { count: row.uses }) : t("notUsed"),
        ].join(" · "),
    },
    { key: "effort", narrow: "hide", header: t("effort"), cell: (row) => t(row.effort) },
    {
      key: "weeks",
      narrow: "hide",
      header: t("duration"),
      cell: (row) => t("weeksCount", { count: row.weeks }),
    },
    { key: "uses", narrow: "hide", header: t("uses"), align: "right", cell: (row) => row.uses },
  ];
  const create = (
    <Button asChild>
      <Link to="/content/experiments/new">
        <Plus aria-hidden />
        {t("create")}
      </Link>
    </Button>
  );
  return (
    <Page>
      <PageHeader title={t("title")} description={t("description")} actions={create} />
      <FilterBar>
        <FilterSelect
          label={t("dimension")}
          all={t("allDimensions")}
          value={search.dimension}
          options={DIMENSIONS.map((key) => ({ value: key, label: localized(DIMENSION_LABELS[key]) }))}
          onChange={(dimension) => onSearch({ ...search, dimension })}
        />
        <FilterSelect
          label={tc("status")}
          all={t("anyStatus")}
          value={search.status}
          options={PUBLISHED_STATES.map((status) => ({ value: status, label: t(status) }))}
          onChange={(status) => onSearch({ ...search, status })}
        />
      </FilterBar>
      <Loaded query={experiments}>
        {(list) => {
          const shown = list.experiments
            .filter(
              (row) =>
                (!search.dimension || row.dimension === search.dimension) &&
                (!search.status || row.published === (search.status === "published")),
            )
            .sort((a, b) => DIMENSIONS.indexOf(a.dimension) - DIMENSIONS.indexOf(b.dimension));
          if (shown.length > 0)
            return (
              <Card className="overflow-hidden py-0">
                <DataTable label={t("title")} columns={columns} rows={shown} rowKey={(row) => row.id} />
              </Card>
            );
          return list.experiments.length > 0 ? (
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
            <EmptyState icon={<FlaskConical />} title={t("empty")} description={t("emptyText")} />
          );
        }}
      </Loaded>
    </Page>
  );
}
