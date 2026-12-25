import { useState, type ReactNode } from "react";
import { ChartColumn, Table2 } from "lucide-react";
import { defineMessages, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { cn } from "@meldgrove/ui/utils";
import { Section } from "./section";

const messages = defineMessages({
  de: { asTable: "Als Tabelle", asChart: "Als Diagramm" },
  en: { asTable: "As a table", asChart: "As a chart" },
});

/**
 * A chart and its numbers. The table is always there for screen readers,
 * because charts are hidden from them; the button shows it to everyone.
 */
export function ChartSection(props: {
  title: string;
  description?: ReactNode;
  /** The table's headings and its rows, as shown. The first column names the row. */
  columns: string[];
  rows: ReactNode[][];
  className?: string;
  children: ReactNode;
}) {
  const t = useT(messages);
  const [table, setTable] = useState(false);
  const label = t(table ? "asChart" : "asTable");
  return (
    <Section
      title={props.title}
      description={props.description}
      className={props.className}
      action={
        <Button
          variant="ghost"
          size="icon-sm"
          title={label}
          aria-label={`${label}: ${props.title}`}
          onClick={() => setTable(!table)}
        >
          {table ? <ChartColumn aria-hidden /> : <Table2 aria-hidden />}
        </Button>
      }
    >
      {table ? null : props.children}
      <div className={table ? "max-h-80 overflow-y-auto" : "sr-only"}>
        <table className="w-full text-sm">
          <caption className="sr-only">{props.title}</caption>
          <thead>
            <tr className="border-b">
              {props.columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={cn(
                    "text-muted-foreground py-2 text-xs font-medium",
                    index === 0 ? "text-left" : "pl-3 text-right",
                  )}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row, index) => (
              <tr key={index} className="border-b last:border-b-0">
                {row.map((cell, column) =>
                  column === 0 ? (
                    <th key={column} scope="row" className="py-1.5 text-left font-normal">
                      {cell}
                    </th>
                  ) : (
                    <td key={column} className="py-1.5 pl-3 text-right tabular-nums">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
