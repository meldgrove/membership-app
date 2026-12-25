import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  XAxis,
  YAxis,
} from "recharts";
import { DIMENSION_LABELS, DIMENSIONS } from "@membership/shared/dimensions";
import type { DimensionScores } from "@membership/shared/scoring";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@meldgrove/ui/chart";
import { cn } from "@meldgrove/ui/utils";
import { useFormatter } from "./format";
import { useLocale } from "./i18n";

/*
 * The charts of both apps. Rules they share: a missing score is a gap, never
 * zero; a series is told apart by its line style and its label, not only by
 * color; charts are hidden from screen readers, so every page shows the same
 * numbers as text or in a table next to them.
 */

/** The three series of a score chart, always in this order, color and line style. */
export const SERIES = {
  now: { color: "var(--series-now)", dash: undefined, width: 2.5 },
  before: { color: "var(--series-before)", dash: "2 4", width: 2 },
  peers: { color: "var(--series-peers)", dash: "8 4", width: 2 },
} as const;
export type SeriesKey = keyof typeof SERIES;
export type ScoreSeries = { key: SeriesKey; label: string; scores: DimensionScores };

/** A line sample and its name, as in the chart. */
export function SeriesLegend(props: { series: { key: SeriesKey; label: string }[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm", props.className)}>
      {props.series.map(({ key, label }) => (
        <li key={key} className="flex items-center gap-2">
          <SeriesMark series={key} />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function SeriesMark({ series }: { series: SeriesKey }) {
  const { color, dash, width } = SERIES[series];
  return (
    <svg width="22" height="8" aria-hidden="true" className="shrink-0">
      <line
        x1="1"
        y1="4"
        x2="21"
        y2="4"
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap="round"
      />
    </svg>
  );
}

function TooltipBox(props: {
  title: ReactNode;
  rows: { mark?: ReactNode; label: ReactNode; value: ReactNode }[];
}) {
  return (
    <div className="bg-popover text-popover-foreground min-w-36 rounded-lg border px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{props.title}</p>
      {props.rows.map((row, index) => (
        <p key={index} className="flex items-center gap-2">
          {row.mark}
          <span className="text-muted-foreground">{row.label}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{row.value}</span>
        </p>
      ))}
    </div>
  );
}

type RadarPoint = { x: number; y: number; value?: unknown };

/** Recharts puts a missing value in the middle, as if it were the lowest score. This leaves a gap instead. */
function GappedRadar(props: { points?: RadarPoint[]; series: SeriesKey }) {
  const points = props.points ?? [];
  const { color, dash, width } = SERIES[props.series];
  const known = points.map((point) => typeof point.value === "number");
  const complete = known.every(Boolean);
  // Begin after a gap, so the line can run past the last axis to the first.
  const start = complete ? 0 : known.indexOf(false) + 1;
  let path = "";
  let pen = false;
  for (let step = 0; step < points.length; step++) {
    const index = (start + step) % points.length;
    if (known[index]) path += `${pen ? "L" : "M"}${points[index]!.x},${points[index]!.y}`;
    pen = known[index]!;
  }
  return (
    <g>
      <path
        d={complete && path ? `${path}Z` : path}
        fill={complete && props.series === "now" ? color : "none"}
        fillOpacity={0.14}
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinejoin="round"
      />
      {points.map((point, index) =>
        known[index] && (props.series === "now" || !complete) ? (
          <circle
            key={index}
            cx={point.x}
            cy={point.y}
            r={props.series === "now" ? 4 : 2.5}
            fill={color}
            stroke="var(--card)"
            strokeWidth={1.5}
          />
        ) : null,
      )}
    </g>
  );
}

/** The seven dimensions on a scale of 1 to 5. */
export function ScoreRadar(props: {
  series: ScoreSeries[];
  /** Off when the page names the series itself, e.g. on switches. */
  legend?: boolean;
  className?: string;
}) {
  const locale = useLocale();
  const format = useFormatter();
  const data = DIMENSIONS.map((dimension) => ({
    name: DIMENSION_LABELS[dimension][locale],
    ...Object.fromEntries(props.series.map(({ key, scores }) => [key, scores[dimension]])),
  }));
  // Drawn back to front, so the current scores lie on top.
  const drawn = [...props.series].reverse();
  return (
    <figure className={props.className}>
      <div aria-hidden="true">
        <ChartContainer config={{}} className="mx-auto aspect-[5/4] max-h-96 w-full">
          {/* The margin holds the longest name, so none is cut on a phone. */}
          <RadarChart
            data={data}
            outerRadius="100%"
            margin={{ top: 24, right: 74, bottom: 24, left: 74 }}
            accessibilityLayer={false}
          >
            <PolarGrid />
            <PolarAngleAxis dataKey="name" tick={{ fontSize: 12, fill: "var(--foreground)" }} />
            <PolarRadiusAxis
              domain={[1, 5]}
              tickCount={5}
              angle={90}
              axisLine={false}
              tick={{ fontSize: 10 }}
            />
            <ChartTooltip
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={label}
                    rows={props.series.map(({ key, label: name }) => ({
                      mark: <SeriesMark series={key} />,
                      label: name,
                      value: format.score(
                        (payload[0]!.payload as Partial<Record<SeriesKey, number | null>>)[key],
                      ),
                    }))}
                  />
                ) : null
              }
            />
            {drawn.map(({ key }) => (
              <Radar
                key={key}
                dataKey={key}
                isAnimationActive={false}
                shape={(shape: { points?: RadarPoint[] }) => (
                  <GappedRadar points={shape.points} series={key} />
                )}
              />
            ))}
          </RadarChart>
        </ChartContainer>
      </div>
      {props.legend === false ? null : <SeriesLegend series={props.series} className="mt-2" />}
    </figure>
  );
}

/** One dimension's score over the rounds, on a scale of 1 to 5. */
export function ScoreTrend(props: {
  points: { label: string; score: number | null }[];
  seriesLabel: string;
  className?: string;
}) {
  const format = useFormatter();
  return (
    <div aria-hidden="true">
      <ChartContainer config={{}} className={cn("aspect-auto h-56 w-full", props.className)}>
        <LineChart data={props.points} margin={{ left: -20, right: 24, top: 12 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            padding={{ left: 16, right: 16 }}
          />
          <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickLine={false} axisLine={false} />
          <ChartTooltip
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={label}
                  rows={[
                    { label: props.seriesLabel, value: format.score(payload[0]!.value as number | null) },
                  ]}
                />
              ) : null
            }
          />
          <Line
            dataKey="score"
            stroke={SERIES.now.color}
            strokeWidth={SERIES.now.width}
            dot={{ r: 4, fill: SERIES.now.color, stroke: "var(--card)", strokeWidth: 1.5 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </div>
  );
}

const DISTRIBUTION_SHADES = [22, 40, 58, 79, 100];

const shade = (index: number) =>
  `color-mix(in oklab, var(--series-now) ${DISTRIBUTION_SHADES[index]}%, var(--card))`;

/** The shades of DistributionBar from 1 to 5, between the names of both ends. */
export function DistributionLegend(props: { from: string; to: string; className?: string }) {
  return (
    <p className={cn("text-muted-foreground flex items-center gap-2 text-xs", props.className)}>
      <span>1 {props.from}</span>
      <span aria-hidden="true" className="flex shrink-0 gap-0.5">
        {DISTRIBUTION_SHADES.map((_, index) => (
          <span key={index} className="h-3 w-4 rounded-sm" style={{ background: shade(index) }} />
        ))}
      </span>
      <span>5 {props.to}</span>
    </p>
  );
}

/** How many people chose 1 to 5: one bar, light for 1 to dark for 5. The numbers are read out as text. */
export function DistributionBar(props: {
  distribution: readonly number[];
  /** Says the numbers in words, for screen readers. */
  description: string;
}) {
  const total = props.distribution.reduce((sum, count) => sum + count, 0);
  if (total === 0) return null;
  return (
    <div
      role="img"
      aria-label={props.description}
      title={props.description}
      className="flex h-3 w-full gap-0.5"
    >
      {props.distribution.map((count, index) =>
        count > 0 ? (
          <span
            key={index}
            className="h-full rounded-sm"
            style={{
              width: `${(count / total) * 100}%`,
              background: shade(index),
            }}
          />
        ) : null,
      )}
    </div>
  );
}

/** Counts over time as bars or a line, one series. */
export function CountChart(props: {
  kind: "bar" | "line";
  data: { label: string; value: number | null }[];
  seriesLabel: string;
  /** Shows values as percentages (shares from 0 to 1). */
  percent?: boolean;
  className?: string;
}) {
  const format = useFormatter();
  const show = (value: number) => (props.percent ? format.percent(value) : format.number(value));
  const axes = [
    <CartesianGrid key="grid" vertical={false} />,
    <XAxis key="x" dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />,
    <YAxis
      key="y"
      allowDecimals={Boolean(props.percent)}
      domain={props.percent ? [0, 1] : [0, "auto"]}
      tickFormatter={show}
      tickLine={false}
      axisLine={false}
      width={44}
    />,
    <ChartTooltip
      key="tooltip"
      cursor={props.kind === "bar" ? { fill: "var(--muted)" } : true}
      content={({ active, payload, label }) =>
        active && payload?.length ? (
          <TooltipBox
            title={label}
            rows={[
              {
                label: props.seriesLabel,
                value: typeof payload[0]!.value === "number" ? show(payload[0]!.value) : "–",
              },
            ]}
          />
        ) : null
      }
    />,
  ];
  const margin = { left: 0, right: 12, top: 8 };
  const config: ChartConfig = {};
  return (
    <div aria-hidden="true">
      <ChartContainer config={config} className={cn("aspect-auto h-52 w-full", props.className)}>
        {props.kind === "bar" ? (
          <BarChart data={props.data} margin={margin} accessibilityLayer={false}>
            {axes}
            <Bar
              dataKey="value"
              fill="var(--series-now)"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
              isAnimationActive={false}
            />
          </BarChart>
        ) : (
          <LineChart data={props.data} margin={margin} accessibilityLayer={false}>
            {axes}
            <Line
              dataKey="value"
              stroke="var(--series-now)"
              strokeWidth={2}
              dot={{ r: 3, fill: "var(--series-now)" }}
              isAnimationActive={false}
            />
          </LineChart>
        )}
      </ChartContainer>
    </div>
  );
}

/** Two counts of the same kind over time, e.g. all members and active ones. */
export function CountComparison(props: {
  kind: "bar" | "line";
  data: { label: string; now: number; peers: number }[];
  /** What the two series are, "now" first. */
  labels: { now: string; peers: string };
  className?: string;
}) {
  const format = useFormatter();
  const series = (["now", "peers"] as const).map((key) => ({ key, label: props.labels[key] }));
  const axes = [
    <CartesianGrid key="grid" vertical={false} />,
    <XAxis key="x" dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />,
    <YAxis
      key="y"
      allowDecimals={false}
      domain={[0, "auto"]}
      tickFormatter={format.number}
      tickLine={false}
      axisLine={false}
      width={44}
    />,
    <ChartTooltip
      key="tooltip"
      cursor={props.kind === "bar" ? { fill: "var(--muted)" } : true}
      content={({ active, payload, label }) =>
        active && payload?.length ? (
          <TooltipBox
            title={label}
            rows={series.map(({ key, label: name }) => ({
              mark: <SeriesMark series={key} />,
              label: name,
              value: format.number((payload[0]!.payload as Record<typeof key, number>)[key]),
            }))}
          />
        ) : null
      }
    />,
  ];
  const margin = { left: 0, right: 12, top: 8 };
  return (
    <div aria-hidden="true">
      <ChartContainer config={{}} className={cn("aspect-auto h-52 w-full", props.className)}>
        {props.kind === "bar" ? (
          <BarChart data={props.data} margin={margin} barGap={2} accessibilityLayer={false}>
            {axes}
            {series.map(({ key }) => (
              <Bar
                key={key}
                dataKey={key}
                fill={SERIES[key].color}
                radius={[4, 4, 0, 0]}
                maxBarSize={16}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        ) : (
          <LineChart data={props.data} margin={margin} accessibilityLayer={false}>
            {axes}
            {series.map(({ key }) => (
              <Line
                key={key}
                dataKey={key}
                stroke={SERIES[key].color}
                strokeWidth={2}
                strokeDasharray={SERIES[key].dash}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        )}
      </ChartContainer>
      {props.kind === "line" ? (
        <SeriesLegend series={series} className="mt-2" />
      ) : (
        <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
          {series.map(({ key, label }) => (
            <li key={key} className="flex items-center gap-2">
              <span className="size-3 rounded-sm" style={{ background: SERIES[key].color }} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
