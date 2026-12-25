import type { ReactNode } from "react";
import { cn } from "@meldgrove/ui/utils";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Numbers. */
  align?: "right";
  className?: string;
  /**
   * In a narrow place each row becomes a block: "title" is its first line,
   * "corner" and "actions" sit at the right of it, "plain" is a line without its label, "only" is one that wide tables leave out, "hide" leaves it out,
   * and everything else becomes a line "label: value".
   */
  narrow?: "title" | "corner" | "actions" | "plain" | "hide" | "only";
};

/**
 * A table that turns into a readable list where there is not enough width
 * for columns (measured on its own place, not on the window). The roles are
 * written out because a changed `display` takes them away.
 */
export function DataTable<T>(props: {
  label: string;
  columns: Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  className?: string;
}) {
  return (
    <div className={cn("@container", props.className)}>
      <table role="table" aria-label={props.label} className="block w-full text-sm @xl:table">
        <thead role="rowgroup" className="sr-only @xl:not-sr-only @xl:table-header-group">
          <tr role="row" className="border-b">
            {props.columns.map((column) => (
              <th
                key={column.key}
                role="columnheader"
                scope="col"
                className={cn(
                  "text-muted-foreground h-10 px-3 text-left align-middle text-xs font-medium whitespace-nowrap first:pl-4 last:pr-4",
                  column.align === "right" && "text-right",
                  column.narrow === "only" && "@xl:hidden",
                )}
              >
                {column.narrow === "actions" ? (
                  <span className="sr-only">{column.header}</span>
                ) : (
                  column.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block @xl:table-row-group">
          {props.rows.map((row) => (
            <tr
              key={props.rowKey(row)}
              role="row"
              className="hover:bg-muted/40 relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 border-b px-4 py-3 last:border-b-0 @xl:table-row @xl:p-0"
            >
              {props.columns.map((column) => (
                <td
                  key={column.key}
                  role="cell"
                  className={cn(
                    "min-w-0 @xl:table-cell @xl:px-3 @xl:py-2.5 @xl:align-middle @xl:first:pl-4 @xl:last:pr-4",
                    column.narrow === "title" && "-order-2",
                    column.narrow === "corner" && "-order-1",
                    column.narrow === "actions" && "-order-1 @xl:w-px @xl:text-right @xl:whitespace-nowrap",
                    column.narrow === "hide" && "hidden",
                    column.narrow === "plain" && "col-span-2",
                    column.narrow === "only" && "col-span-2 @xl:hidden",
                    column.narrow === undefined && "col-span-2 flex justify-between gap-4",
                    column.align === "right" && "tabular-nums @xl:text-right",
                    column.className,
                  )}
                >
                  {column.narrow === undefined ? (
                    <>
                      <span aria-hidden="true" className="text-muted-foreground shrink-0 @xl:hidden">
                        {column.header}
                      </span>
                      <span className="min-w-0 text-right @xl:text-inherit">{column.cell(row)}</span>
                    </>
                  ) : (
                    column.cell(row)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Makes a link inside a row's title cover the whole row. */
export const ROW_LINK =
  "font-medium underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:after:ring-ring/50 focus-visible:after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-inset";
/** Controls inside such a row stay above the link. */
export const ABOVE_ROW_LINK = "relative z-10";
