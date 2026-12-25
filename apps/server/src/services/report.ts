import PDFDocument from "pdfkit";
import {
  DIMENSION_GROUPS,
  DIMENSION_LABELS,
  DIMENSIONS,
  GROUP_LABELS,
  type Dimension,
  type Locale,
} from "@membership/shared/dimensions";
import { MIN_PEERS, type DimensionScores } from "@membership/shared/scoring";
import type { CheckInState } from "@membership/shared/api/member";
import { reportFormat, summarize, type ReportData, type ReportRun } from "./report-data";
import { printable } from "./report-text";

const PAGE = { width: 595.28, height: 841.89, side: 56, top: 48, bottom: 72 };
const WIDTH = PAGE.width - 2 * PAGE.side;
const RIGHT = PAGE.width - PAGE.side;
const INK = "#171717";
const MUTED = "#5c5c5c";
const LINE = "#dedede";
const REGULAR = "Helvetica";
const BOLD = "Helvetica-Bold";

/** Color and line style of each series, as in the apps' charts. */
const SERIES = {
  now: { color: "#008365", dash: undefined, width: 2 },
  before: { color: "#6D5BD0", dash: [1, 3.5], width: 1.6 },
  peers: { color: "#CD4B0C", dash: [6, 3.5], width: 1.6 },
} as const;
type SeriesKey = keyof typeof SERIES;
type Series = { key: SeriesKey; label: string; scores: DimensionScores };

/** More would turn the report into an archive; the app has them all. */
const MAX_RUNS = { running: 4, finished: 4 };
const MAX_TEXT = 320;

const TEXTS = {
  de: {
    title: "KI-Bericht",
    round: (number: number, date: string) => `Runde ${number}, beendet am ${date}`,
    respondents: (count: number, of: number) => `${count} von ${of} Personen haben geantwortet`,
    now: "Diese Runde",
    before: "Runde davor",
    peers: "Andere Organisationen",
    noPeers: `Der Vergleich mit anderen erscheint, sobald ${MIN_PEERS} andere Organisationen Ergebnisse haben.`,
    focus: "Fokus bis zur nächsten Runde",
    noFocus: "Noch nicht gewählt",
    scores: "Werte je Dimension",
    columns: ["Bereich", "Dimension", "Wert", "Änderung", "Andere"],
    experiments: "Experimente",
    noExperiments: "Es wurde noch kein Experiment gestartet.",
    running: "Laufen gerade",
    finished: "Abgeschlossen",
    more: (count: number) =>
      count === 1
        ? "Ein weiteres Experiment steht in der App."
        : `${count} weitere Experimente stehen in der App.`,
    since: (date: string) => `läuft seit ${date}`,
    last: "zuletzt",
    goal: "Ziel",
    learning: "Gelernt",
    states: { on_track: "auf Kurs", difficult: "schwierig", stuck: "festgefahren" },
    outcomes: {
      worked: "Hat funktioniert",
      partly: "Hat teilweise funktioniert",
      not: "Hat nicht funktioniert",
      stopped: "Abgebrochen",
    },
    notes: "So entstehen die Werte",
    explanation: [
      "Alle Eingeladenen bewerten dieselben Aussagen von 1 (trifft gar nicht zu) bis 5 (trifft voll zu). Der Wert einer Dimension ist der Durchschnitt aller Antworten auf ihre Aussagen. „Weiß nicht“ zählt nicht mit. Ein Strich bedeutet: Es gibt keine Antworten oder keinen Vergleich.",
      `Der Vergleich ist der Durchschnitt der neuesten Ergebnisse anderer Organisationen. Jede zählt gleich viel, und es müssen mindestens ${MIN_PEERS} sein.`,
      "Die Antworten einzelner Personen sieht niemand außer ihnen selbst. Dieser Bericht enthält nur gemeinsame Ergebnisse beendeter Runden.",
    ],
    page: (page: number, of: number) => `Seite ${page} von ${of}`,
  },
  en: {
    title: "AI report",
    round: (number: number, date: string) => `Round ${number}, closed on ${date}`,
    respondents: (count: number, of: number) => `${count} of ${of} people answered`,
    now: "This round",
    before: "Round before",
    peers: "Other organizations",
    noPeers: `The comparison appears once ${MIN_PEERS} other organizations have results.`,
    focus: "Focus until the next round",
    noFocus: "Not chosen yet",
    scores: "Scores by dimension",
    columns: ["Area", "Dimension", "Score", "Change", "Others"],
    experiments: "Experiments",
    noExperiments: "No experiment has been started yet.",
    running: "Running now",
    finished: "Finished",
    more: (count: number) =>
      count === 1 ? "The app has one more experiment." : `The app has ${count} more experiments.`,
    since: (date: string) => `running since ${date}`,
    last: "latest",
    goal: "Goal",
    learning: "Learned",
    states: { on_track: "on track", difficult: "difficult", stuck: "stuck" },
    outcomes: {
      worked: "Worked",
      partly: "Partly worked",
      not: "Did not work",
      stopped: "Stopped",
    },
    notes: "How the scores are made",
    explanation: [
      "Everyone invited rates the same statements from 1 (not true at all) to 5 (completely true). A dimension's score is the average of all answers to its statements. “Don't know” does not count. A dash means there are no answers or nothing to compare.",
      `The comparison is the average of other organizations' newest results. Each counts the same, and there must be at least\u00a0${MIN_PEERS}.`,
      "Nobody but the people themselves sees what one person answered. This report holds only shared results of closed rounds.",
    ],
    page: (page: number, of: number) => `Page ${page} of ${of}`,
  },
} satisfies Record<Locale, { states: Record<CheckInState, string> } & Record<string, unknown>>;

/** The management report: A4, vector drawing, only fonts every PDF reader has. */
export async function reportPdf(data: ReportData, locale: Locale): Promise<Buffer> {
  const t = TEXTS[locale];
  const format = reportFormat(locale);
  const organization = printable(data.organization);
  const roundLine = t.round(data.round.number, format.date(data.round.closedAt));
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: PAGE.top, bottom: PAGE.bottom, left: PAGE.side, right: PAGE.side },
    bufferPages: true,
    lang: locale,
    displayTitle: true,
    info: {
      Title: `${t.title}: ${organization}, ${roundLine}`,
      Author: printable(data.appName),
      CreationDate: new Date(data.round.closedAt),
    },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const rule = (y: number, color = LINE, width = 0.75) =>
    doc.moveTo(PAGE.side, y).lineTo(RIGHT, y).lineWidth(width).strokeColor(color).stroke();
  const write = (
    text: string,
    x: number,
    y: number,
    style: { font?: string; size?: number; color?: string } & PDFKit.Mixins.TextOptions = {},
  ) => {
    const { font = REGULAR, size = 9.5, color = INK, ...options } = style;
    doc.font(font).fontSize(size).fillColor(color).text(text, x, y, options);
    return doc.y;
  };
  /** Starts a new page unless this much still fits. */
  const room = (height: number, y: number) => {
    if (y + height <= PAGE.height - PAGE.bottom) return y;
    doc.addPage();
    return PAGE.top;
  };

  // ---- Page 1: what the round showed
  let y = write(t.title, PAGE.side, PAGE.top, { font: BOLD, size: 10, color: SERIES.now.color });
  write(printable(data.appName), PAGE.side, PAGE.top, {
    size: 10,
    color: MUTED,
    width: WIDTH,
    align: "right",
  });
  const long = doc.font(BOLD).fontSize(25).heightOfString(organization, { width: WIDTH }) > 62;
  y = write(organization, PAGE.side, y + 14, {
    font: BOLD,
    size: long ? 18 : 25,
    width: WIDTH,
    lineGap: 1,
    height: 72,
    ellipsis: true,
  });
  y = write(`${roundLine}. ${t.respondents(data.round.respondents, data.round.invited)}.`, PAGE.side, y + 5, {
    size: 10.5,
    color: MUTED,
    width: WIDTH,
  });
  y = write(summarize(data, locale), PAGE.side, y + 14, { size: 12, width: WIDTH, lineGap: 3.5 });

  const series: Series[] = [{ key: "now", label: t.now, scores: data.round.scores }];
  if (data.before) series.push({ key: "before", label: t.before, scores: data.before.scores });
  const hasPeers = Object.values(data.peers).some((score) => score !== null);
  if (hasPeers) series.push({ key: "peers", label: t.peers, scores: data.peers });

  const radarTop = y + 16;
  const radarHeight = 286;
  const radar = { x: PAGE.side + 162, y: radarTop + radarHeight / 2 + 4, radius: 104 };
  drawRadar(doc, radar, series, locale);

  const side = { x: PAGE.side + 336, width: WIDTH - 336 };
  let sideY = radarTop + 50;
  for (const { key, label } of series) {
    drawMark(doc, key, side.x, sideY + 5);
    sideY = write(label, side.x + 32, sideY, { width: side.width - 32 }) + 6;
  }
  if (!hasPeers)
    sideY = write(t.noPeers, side.x, sideY + 2, { size: 8.5, color: MUTED, width: side.width, lineGap: 1.5 });
  sideY = write(t.focus, side.x, sideY + 22, { font: BOLD, width: side.width }) + 4;
  if (data.focus.length === 0) write(t.noFocus, side.x, sideY, { color: MUTED, width: side.width });
  for (const dimension of data.focus)
    sideY = write(DIMENSION_LABELS[dimension][locale], side.x, sideY, { size: 12, width: side.width }) + 3;

  y = room(210, radarTop + radarHeight + 10);
  y = write(t.scores, PAGE.side, y, { font: BOLD, size: 13 }) + 9;
  y = drawTable(y);

  /** Scores by dimension. Numbers end at the same line, so their decimals do too. */
  function drawTable(top: number) {
    const names = [PAGE.side, PAGE.side + 164];
    const ends = [PAGE.side + 332, PAGE.side + 410, RIGHT];
    const row = 21;
    const cells = (values: string[], at: number, styles: { font?: string; color?: string }[]) =>
      values.forEach((value, index) => {
        const style = { size: 10, lineBreak: false, ...styles[index] };
        if (index < 2) write(value, names[index]!, at, style);
        else {
          const width = doc
            .font(style.font ?? REGULAR)
            .fontSize(style.size)
            .widthOfString(value);
          write(value, ends[index - 2]! - width, at, style);
        }
      });
    cells(t.columns, top, Array(5).fill({ size: 8.5, color: MUTED }));
    let at = top + 16;
    for (const group of DIMENSION_GROUPS) {
      rule(at);
      group.dimensions.forEach((dimension: Dimension, index) => {
        const score = data.round.scores[dimension];
        cells(
          [
            index === 0 ? GROUP_LABELS[group.key][locale] : "",
            DIMENSION_LABELS[dimension][locale],
            format.score(score),
            format.change(score, data.before?.scores[dimension]),
            format.score(data.peers[dimension]),
          ],
          at + 6.5,
          [{ color: MUTED }, {}, { font: BOLD }, {}, {}],
        );
        at += row;
      });
    }
    rule(at);
    return at;
  }

  // ---- From page 2: what the organization does about it
  doc.addPage();
  y = write(t.experiments, PAGE.side, PAGE.top, { font: BOLD, size: 18 }) + 12;
  const running = data.runs.filter((run) => run.status === "running");
  const ended = data.runs.filter((run) => run.status !== "running");
  if (data.runs.length === 0) y = write(t.noExperiments, PAGE.side, y, { size: 10.5, color: MUTED }) + 12;
  drawRuns(t.running, running, MAX_RUNS.running);
  drawRuns(t.finished, ended, MAX_RUNS.finished);

  function drawRuns(title: string, runs: ReportRun[], max: number) {
    if (runs.length === 0) return;
    const entries = runs.slice(0, max).map(describe);
    y = room(24 + entries[0]!.height, y);
    y = write(title, PAGE.side, y, { font: BOLD, size: 11, color: SERIES.now.color }) + 8;
    for (const entry of entries) {
      y = room(entry.height, y);
      rule(y);
      y = write(entry.title, PAGE.side, y + 9, { font: BOLD, size: 11, width: WIDTH });
      y = write(entry.facts, PAGE.side, y + 3, { size: 9.5, color: MUTED, width: WIDTH });
      if (entry.text) y = write(entry.text, PAGE.side, y + 5, { size: 10, width: WIDTH, lineGap: 2.5 });
      y += 10;
    }
    if (runs.length > max)
      y = write(t.more(runs.length - max), PAGE.side, room(20, y), { color: MUTED, width: WIDTH }) + 8;
    y += 14;
  }

  function describe(run: ReportRun) {
    const facts = [DIMENSION_LABELS[run.experiment.dimension][locale]];
    let text: string | null;
    if (run.status === "running") {
      facts.push(t.since(format.date(run.startedOn)));
      if (run.lastCheckIn) facts.push(`${t.last} ${t.states[run.lastCheckIn.state]}`);
      text = run.goal && `${t.goal}: ${run.goal}`;
    } else {
      facts.push(`${format.date(run.startedOn)} – ${format.date(run.finishedAt!)}`);
      facts.push(t.outcomes[run.outcome ?? "stopped"]);
      text = run.learning && `${t.learning}: ${run.learning}`;
    }
    const entry = {
      title: printable(run.experiment.title[locale]),
      facts: facts.join(" · "),
      text: text && shorten(printable(text), MAX_TEXT),
    };
    const lines = (font: string, size: number, value: string, lineGap = 0) =>
      doc.font(font).fontSize(size).heightOfString(value, { width: WIDTH, lineGap });
    const height =
      22 +
      lines(BOLD, 11, entry.title) +
      lines(REGULAR, 9.5, entry.facts) +
      (entry.text ? 5 + lines(REGULAR, 10, entry.text, 2.5) : 0);
    return { ...entry, height };
  }

  const notes = t.explanation.join("\n");
  const noteStyle = { width: WIDTH, lineGap: 2.5, paragraphGap: 5 };
  const notesHeight = 30 + doc.font(REGULAR).fontSize(9).heightOfString(notes, noteStyle);
  y = room(notesHeight, y + 6);
  y = write(t.notes, PAGE.side, y, { font: BOLD, size: 11 }) + 6;
  write(notes, PAGE.side, y, { size: 9, color: MUTED, ...noteStyle });

  // ---- Footers, once the number of pages is known
  const { count } = doc.bufferedPageRange();
  for (let page = 0; page < count; page++) {
    doc.switchToPage(page);
    doc.page.margins.bottom = 0;
    const footer = PAGE.height - 42;
    rule(footer - 10);
    const style = { size: 8.5, color: MUTED, lineBreak: false };
    const number = t.page(page + 1, count);
    const numberWidth = doc.font(REGULAR).fontSize(8.5).widthOfString(number);
    write(number, RIGHT - numberWidth, footer, style);
    const name = fit(doc, organization, WIDTH - numberWidth - 130);
    write(`${name} · ${t.title} · ${t.round(data.round.number, "").split(",")[0]}`, PAGE.side, footer, style);
  }
  doc.end();
  return finished;
}

const shorten = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, "")} …`;

/** A text cut to a width, in the current font. */
function fit(doc: PDFKit.PDFDocument, text: string, width: number) {
  let short = text;
  while (short && doc.widthOfString(short === text ? text : `${short}…`) > width) short = short.slice(0, -1);
  return short === text ? text : `${short.trimEnd()}…`;
}

function stroke(doc: PDFKit.PDFDocument, key: SeriesKey) {
  const { color, dash, width } = SERIES[key];
  doc.lineWidth(width).strokeColor(color).lineCap("round").lineJoin("round");
  if (dash) doc.dash(dash[0], { space: dash[1] });
  doc.stroke().undash().lineCap("butt");
}

/** A line sample for the legend. */
function drawMark(doc: PDFKit.PDFDocument, key: SeriesKey, x: number, y: number) {
  doc.moveTo(x + 1, y).lineTo(x + 23, y);
  stroke(doc, key);
}

/** The seven dimensions on a scale from 1 (middle) to 5. A missing score is a gap. */
function drawRadar(
  doc: PDFKit.PDFDocument,
  center: { x: number; y: number; radius: number },
  series: Series[],
  locale: Locale,
) {
  const format = reportFormat(locale);
  const at = (index: number, distance: number) => {
    const angle = (index / DIMENSIONS.length) * 2 * Math.PI - Math.PI / 2;
    return { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance };
  };
  const radiusOf = (score: number) => ((score - 1) / 4) * center.radius;

  for (const level of [2, 3, 4, 5]) {
    DIMENSIONS.forEach((_, index) => {
      const point = at(index, radiusOf(level));
      if (index === 0) doc.moveTo(point.x, point.y);
      else doc.lineTo(point.x, point.y);
    });
    doc.closePath().lineWidth(0.6).strokeColor(LINE).stroke();
  }
  DIMENSIONS.forEach((_, index) => {
    const end = at(index, center.radius);
    doc.moveTo(center.x, center.y).lineTo(end.x, end.y).lineWidth(0.6).strokeColor(LINE).stroke();
  });

  // The scale, beside the axis that points up. The series are drawn over it.
  doc.font(REGULAR).fontSize(7.5).fillColor(MUTED);
  for (const level of [1, 2, 3, 4, 5])
    doc.text(String(level), center.x + 4, center.y - radiusOf(level) - (level === 5 ? -2 : 3), {
      lineBreak: false,
    });

  // Back to front, so this round lies on top.
  for (const { key, scores } of [...series].reverse()) {
    const points = DIMENSIONS.map((dimension, index) => {
      const score = scores[dimension];
      return score === null ? null : at(index, radiusOf(score));
    });
    const complete = points.every((point) => point !== null);
    // Begin after a gap, so the line can run past the last axis to the first.
    const start = complete ? 0 : points.indexOf(null) + 1;
    const line = () => {
      let pen = false;
      for (let step = 0; step < points.length; step++) {
        const point = points[(start + step) % points.length];
        if (point && pen) doc.lineTo(point.x, point.y);
        else if (point) doc.moveTo(point.x, point.y);
        pen = Boolean(point);
      }
      if (complete) doc.closePath();
    };
    if (complete && key === "now") {
      line();
      doc.fillOpacity(0.14).fill(SERIES.now.color).fillOpacity(1);
    }
    line();
    stroke(doc, key);
    if (key === "now" || !complete)
      for (const point of points)
        if (point)
          doc
            .circle(point.x, point.y, key === "now" ? 3 : 2)
            .lineWidth(1)
            .fillAndStroke(SERIES[key].color, "#ffffff");
  }

  DIMENSIONS.forEach((dimension, index) => {
    const label = DIMENSION_LABELS[dimension][locale];
    const score = format.score(series[0]!.scores[dimension]);
    const point = at(index, center.radius + 12);
    const place = (text: string, y: number) => {
      const width = doc.widthOfString(text);
      const offset = Math.abs(point.x - center.x) < 1 ? width / 2 : point.x < center.x ? width : 0;
      doc.text(text, point.x - offset, y, { lineBreak: false });
    };
    // Two lines: above the top axis, beside the middle ones, below the lowest.
    const height = Math.sin((index / DIMENSIONS.length) * 2 * Math.PI - Math.PI / 2);
    const top = point.y - 12 + height * 12;
    doc.font(REGULAR).fontSize(9.5).fillColor(INK);
    place(label, top);
    doc.font(BOLD).fontSize(10).fillColor(SERIES.now.color);
    place(score, top + 12);
  });
}
