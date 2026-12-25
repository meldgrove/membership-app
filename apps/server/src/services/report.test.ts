import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "@membership/shared/dimensions";
import type { DimensionScores } from "@membership/shared/scoring";
import { reportPdf } from "./report";
import { reportFormat, summarize, type ReportData } from "./report-data";
import { printable } from "./report-text";
import { csvField } from "./results-csv";

const scores = (...values: (number | null)[]) =>
  Object.fromEntries(DIMENSIONS.map((key, index) => [key, values[index] ?? null])) as DimensionScores;
const round = (number: number, values: DimensionScores) => ({
  id: "round",
  number,
  closedAt: "2026-12-18T15:00:00Z",
  respondents: 5,
  invited: 9,
  scores: values,
});

describe("the summary", () => {
  it("names the highest and lowest dimension and the biggest change", () => {
    const text = summarize(
      { round: round(2, scores(3.8, 3, 2.4)), before: round(1, scores(3.7, 3, 3.1)) },
      "de",
    );
    expect(text).toContain("Am höchsten liegt Ausrichtung mit 3,8 von 5, am niedrigsten Governance mit 2,4.");
    expect(text).toContain("Governance: von 3,1 auf 2,4");
  });

  it("works without scores, without an earlier round and without a change", () => {
    const flat = round(1, scores(3, 3));
    expect(summarize({ round: round(1, scores()), before: null }, "en")).toMatch(/not bring enough answers/);
    expect(summarize({ round: flat, before: null }, "en")).toMatch(/score 3.0 out of 5.*first round/);
    expect(summarize({ round: flat, before: flat }, "en")).toMatch(/have not changed/);
  });

  it("shows a missing number as a dash and a change that fits the scores shown", () => {
    const format = reportFormat("de");
    expect([format.score(null), format.change(3, null), format.change(null, 3)]).toEqual(["–", "–", "–"]);
    expect(format.change(2.44, 3.05)).toBe("–0,7");
    expect(format.change(3, 3)).toBe("0,0");
  });
});

it("keeps only characters the PDF fonts have", () => {
  expect(printable("Größe „gut“ – 5 €")).toBe("Größe „gut“ – 5 €");
  expect(printable("Łódź → 🚀 ok\u0007\u00ad")).toBe("Lódz -> ok");
  expect(printable("東京")).toBe("??");
});

it("writes a PDF of two or three pages, however much there is to say", async () => {
  const text = "Ein sehr langer Satz ohne Ende. ".repeat(60);
  const run = {
    experiment: { id: "one", dimension: "people" as const, title: { de: text.slice(0, 150), en: "One" } },
    startedOn: "2026-09-01",
    lastCheckIn: null,
    goal: text,
    learning: text,
  };
  const data: ReportData = {
    appName: "Community",
    organization: "Beispiel ".repeat(16).trim(),
    round: round(2, scores(3, null, 5)),
    before: null,
    peers: scores(),
    focus: [],
    runs: [
      ...Array(8).fill({ ...run, status: "running", outcome: null, finishedAt: null }),
      ...Array(8).fill({ ...run, status: "done", outcome: "worked", finishedAt: "2026-10-01T10:00:00Z" }),
    ],
  };
  const pdf = await reportPdf(data, "de");
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(3);
});

it("protects spreadsheets from formulas", () => {
  expect(csvField("=1+1")).toBe("'=1+1");
  expect(csvField("\t@cmd")).toBe("'\t@cmd");
  expect(csvField('A; "B"')).toBe('"A; ""B"""');
  expect(csvField(-1)).toBe("-1");
});
