/**
 * The seven areas in which an organization becomes AI-native, in three
 * groups. The order is fixed: charts, forms and reports follow it.
 */
export const DIMENSIONS = [
  "direction",
  "execution",
  "governance",
  "people",
  "assets",
  "adaptability",
  "resilience",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_GROUPS = [
  { key: "works", dimensions: ["direction", "execution", "governance"] },
  { key: "worksWith", dimensions: ["people", "assets"] },
  { key: "change", dimensions: ["adaptability", "resilience"] },
] as const satisfies readonly { key: string; dimensions: readonly Dimension[] }[];
export type DimensionGroup = (typeof DIMENSION_GROUPS)[number]["key"];

export type Locale = "de" | "en";
export const LOCALES = ["de", "en"] as const;
/** A text in both languages. */
export type LocalizedText = { de: string; en: string };

export const GROUP_LABELS: Record<DimensionGroup, LocalizedText> = {
  works: { de: "Wie sie arbeitet", en: "How it works" },
  worksWith: { de: "Womit sie arbeitet", en: "What it works with" },
  change: { de: "Wie sie mit Wandel umgeht", en: "How it handles change" },
};

export const DIMENSION_LABELS: Record<Dimension, LocalizedText> = {
  direction: { de: "Ausrichtung", en: "Direction" },
  execution: { de: "Umsetzung", en: "Execution" },
  governance: { de: "Governance", en: "Governance" },
  people: { de: "Menschen", en: "People" },
  assets: { de: "Ressourcen", en: "Assets" },
  adaptability: { de: "Anpassung", en: "Adaptability" },
  resilience: { de: "Resilienz", en: "Resilience" },
};

export const DIMENSION_QUESTIONS: Record<Dimension, LocalizedText> = {
  direction: {
    de: "Wohin wollen wir, und ist unser Ziel mutig genug, um Entscheidungen zu leiten?",
    en: "Where do we want to go, and is the purpose bold enough to guide decisions?",
  },
  execution: {
    de: "Wie erledigen Menschen und KI gemeinsam die Arbeit?",
    en: "How do people and AI get the work done?",
  },
  governance: {
    de: "Wer entscheidet, was darf KI tun, und wer ist verantwortlich?",
    en: "Who decides, what may AI do, and who is responsible?",
  },
  people: {
    de: "Haben die Menschen die nötigen Werkzeuge, Fähigkeiten, Zeit und Haltung?",
    en: "Do people have the tools, skills, time and mindset?",
  },
  assets: {
    de: "Was gehört uns, was mieten oder teilen wir? Dazu zählen Wissen, Daten und Technik.",
    en: "What do we own, what do we rent or share? Includes knowledge, data and technology.",
  },
  adaptability: {
    de: "Wie schnell lernen, verändern, wachsen und verkleinern wir uns?",
    en: "How fast do we learn, change, grow and shrink?",
  },
  resilience: {
    de: "Was passiert, wenn etwas ausfällt, angegriffen wird oder verschwindet?",
    en: "What happens when something fails, is attacked or disappears?",
  },
};
