import type { Dimension } from "@membership/shared/dimensions";
import type { CheckInState, RunOutcome } from "@membership/shared/api/member";

/*
 * Invented organizations and people for development. Days count back from
 * today, so the data always looks current. People are named by their position
 * in `people`; the first is the lead.
 */
export type DemoRun = {
  /** German title of one of the default experiments. */
  experiment: string;
  owner: number;
  every: 7 | 14 | 28;
  goal?: string;
  checkIns: [state: CheckInState, note: string | null][];
} & (
  | { nextCheckInIn: number; steps: number }
  | { finishedDaysAgo: number; outcome: RunOutcome | null; learning: string | null }
);

export type DemoThread = {
  person: number;
  subject: string;
  closed?: boolean;
  /** The person has not opened the newest answer yet. */
  unread?: boolean;
  messages: { from: "member" | "admin"; hoursAgo: number; body: string }[];
};

export type DemoOrganization = {
  name: string;
  seats: number;
  people: string[];
  /** Invited, never signed in. */
  invited?: { name: string; daysAgo: number }[];
  notes?: string;
  paused?: boolean;
  endsInDays?: number;
  createdDaysAgo?: number;
  /** When the newest round opened; the ones before it three months apart. */
  lastRoundDaysAgo?: number;
  closedRounds: number;
  /** How many statements of an open round are answered. */
  openRound?: number;
  /** Usual answer in the first round, and how much it rises per round. */
  level: number;
  rise: number;
  strong: Dimension[];
  weak: Dimension[];
  focus?: Dimension[];
  runs?: DemoRun[];
  threads?: DemoThread[];
};

export const DEMO_ADMINS = [
  { name: "Robin Muster", email: "admin@example.org", adminRole: "admin" },
  { name: "Toni Muster", email: "superadmin@example.org", adminRole: "superadmin" },
] as const;

/** People with an address of their own; everyone else gets first.last@example.org. */
export const DEMO_EMAILS: Record<string, string> = {
  "Lena Beispiel": "lead@example.org",
  "Mika Beispiel": "member@example.org",
};

export const DEMO_ORGANIZATIONS: DemoOrganization[] = [
  {
    name: "Beispielwerk e. V.",
    seats: 10,
    people: [
      "Lena Beispiel",
      "Mika Beispiel",
      "Jonas Lindenblatt",
      "Aylin Sommerwind",
      "Paul Kieselstein",
      "Noor Abendrot",
    ],
    notes: "Lena ist unsere Ansprechperson. Nächstes Gespräch nach der vierten Runde.",
    lastRoundDaysAgo: 9,
    closedRounds: 3,
    openRound: 11,
    level: 2.5,
    rise: 0.3,
    strong: ["direction", "people"],
    weak: ["governance", "resilience"],
    focus: ["governance", "resilience"],
    runs: [
      {
        experiment: "KI-Regeln auf einer Seite",
        owner: 1,
        every: 7,
        goal: "Alle kennen die Regeln und finden sie in einer Minute.",
        checkIns: [
          ["on_track", "Der erste Entwurf steht. Drei Fragen klären wir am Montag."],
          ["on_track", "Die Regeln passen auf eine Seite. Jetzt sammeln wir Rückmeldungen."],
        ],
        nextCheckInIn: 2,
        steps: 2,
      },
      {
        experiment: "Sichere Konten in einer Woche",
        owner: 0,
        every: 7,
        checkIns: [["difficult", "Zwei Dienste bieten keinen zweiten Faktor an."]],
        nextCheckInIn: 0,
        steps: 1,
      },
      {
        experiment: "KI-Sprechstunde im Team",
        owner: 3,
        every: 14,
        goal: "Jede Woche lernen mindestens zwei Personen etwas Neues.",
        checkIns: [
          ["on_track", "Vier Leute waren da, das Protokoll-Beispiel kam gut an."],
          ["on_track", null],
        ],
        finishedDaysAgo: 48,
        outcome: "worked",
        learning: "Kurz und regelmäßig wirkt besser als ein langer Workshop. Wir machen weiter.",
      },
      {
        experiment: "Vom Einzelchat zum Teamablauf",
        owner: 2,
        every: 14,
        checkIns: [["difficult", "Die Vorlage passt nur für zwei von fünf Fällen."]],
        finishedDaysAgo: 120,
        outcome: "partly",
        learning: "Wir hätten mit einer kleineren Aufgabe anfangen sollen.",
      },
    ],
    threads: [
      {
        person: 0,
        subject: "Können wir die vierte Runde verlängern?",
        unread: true,
        messages: [
          {
            from: "member",
            hoursAgo: 52,
            body: "Hallo, bei uns ist gerade viel los. Können wir die Runde eine Woche länger offen lassen?",
          },
          {
            from: "admin",
            hoursAgo: 28,
            body: "Hallo Lena, das geht von selbst: Die Runde bleibt offen, bis ihr eure Antworten abschickt.",
          },
        ],
      },
      {
        person: 1,
        subject: "Beispiele für KI-Regeln",
        closed: true,
        messages: [
          { from: "member", hoursAgo: 410, body: "Habt ihr Beispiele, an denen wir uns orientieren können?" },
          {
            from: "admin",
            hoursAgo: 390,
            body: "Ja, fangt mit drei Fragen an: Welche Werkzeuge, welche Daten, wer entscheidet?",
          },
          { from: "member", hoursAgo: 385, body: "Das hilft uns weiter, vielen Dank!" },
        ],
      },
    ],
  },
  {
    name: "Gartenstadt Lindenau",
    seats: 12,
    people: [
      "Clara Rosenbusch",
      "Emre Apfelbaum",
      "Sofie Wiesengrund",
      "Henrik Taubenschlag",
      "Milena Kornblume",
      "Oskar Regenbogen",
      "Yara Steinpilz",
      "Benno Wolkenstein",
    ],
    invited: [{ name: "Greta Haselnuss", daysAgo: 12 }],
    lastRoundDaysAgo: 58,
    closedRounds: 4,
    level: 2.3,
    rise: 0.35,
    strong: ["people", "adaptability"],
    weak: ["assets", "execution"],
    focus: ["assets"],
    runs: [
      {
        experiment: "Die zehn wichtigsten Fragen",
        owner: 2,
        every: 14,
        goal: "Neue im Team finden Antworten ohne Nachfragen.",
        checkIns: [
          ["on_track", "Sechs von zehn Fragen sind beantwortet."],
          ["on_track", null],
        ],
        nextCheckInIn: 6,
        steps: 3,
      },
      {
        experiment: "KI-Sprechstunde im Team",
        owner: 1,
        every: 14,
        checkIns: [["on_track", null]],
        finishedDaysAgo: 150,
        outcome: "worked",
        learning: "Eigene Beispiele aus der Woche mitbringen, dann reden alle mit.",
      },
      {
        experiment: "Ein Satz, der entscheidet",
        owner: 0,
        every: 7,
        checkIns: [["on_track", "Der Satz hängt jetzt an der Wand."]],
        finishedDaysAgo: 75,
        outcome: "worked",
        learning: "Der Satz hat uns drei Diskussionen erspart.",
      },
    ],
    threads: [
      {
        person: 1,
        subject: "Zugang für eine Kollegin",
        messages: [
          {
            from: "member",
            hoursAgo: 20,
            body: "Greta hat ihre Einladung offenbar nicht bekommen. Könnt ihr bitte nachsehen?",
          },
        ],
      },
    ],
  },
  {
    name: "Kulturhaus Musterufer",
    seats: 6,
    people: ["Ida Silberfaden", "Kolja Paukenschlag", "Mina Farbenfroh", "Rasmus Vorhang", "Leyla Lampion"],
    lastRoundDaysAgo: 44,
    closedRounds: 3,
    level: 2.7,
    rise: 0.2,
    strong: ["adaptability", "direction"],
    weak: ["resilience"],
    focus: ["resilience", "people"],
    runs: [
      {
        experiment: "Anbieterwechsel für einen Tag",
        owner: 1,
        every: 7,
        checkIns: [["on_track", null]],
        finishedDaysAgo: 18,
        outcome: "not",
        learning: "Ohne Export der Vorlagen ging nichts. Das holen wir zuerst nach.",
      },
      {
        experiment: "KI-Sprechstunde im Team",
        owner: 0,
        every: 14,
        checkIns: [["difficult", "Freitags ist kaum jemand da."]],
        finishedDaysAgo: 95,
        outcome: "partly",
        learning: "Dienstag vor der Teamsitzung klappt besser.",
      },
    ],
  },
  {
    name: "Lernwerkstatt Beispielhausen gGmbH",
    seats: 15,
    people: [
      "David Kreidestrich",
      "Hanna Tintenklecks",
      "Samir Buchrücken",
      "Pauline Pausenbrot",
      "Till Rechenschieber",
      "Zoe Wissbegier",
      "Fiete Landkarte",
    ],
    lastRoundDaysAgo: 17,
    closedRounds: 2,
    openRound: 5,
    level: 2.2,
    rise: 0.4,
    strong: ["people"],
    weak: ["governance", "execution"],
    focus: ["execution"],
    runs: [
      {
        experiment: "Einen Ablauf neu denken",
        owner: 1,
        every: 14,
        goal: "Die Anmeldung zu Kursen braucht halb so viel Zeit.",
        checkIns: [
          ["on_track", "Den heutigen Ablauf haben wir aufgezeichnet."],
          ["stuck", "Uns fehlt eine Entscheidung, wer die Daten pflegen darf."],
        ],
        nextCheckInIn: 5,
        steps: 1,
      },
    ],
    threads: [
      {
        person: 0,
        subject: "Rechnung für das nächste Jahr",
        messages: [
          { from: "member", hoursAgo: 200, body: "An wen schicken wir die neue Rechnungsadresse?" },
          { from: "admin", hoursAgo: 180, body: "Schreib sie einfach hier hinein, wir ändern sie dann." },
          {
            from: "member",
            hoursAgo: 70,
            body: "Danke. Die neue Adresse ist Musterweg 1 in 00000 Beispielhausen.",
          },
        ],
      },
    ],
  },
  {
    name: "Stiftung Musterblick",
    seats: 8,
    people: [
      "Viktoria Fernglas",
      "Anton Weitblick",
      "Selin Morgentau",
      "Georg Leuchtturm",
      "Marta Kompass",
      "Elias Horizont",
    ],
    endsInDays: 32,
    notes: "Möchte vor der Verlängerung über weitere Plätze sprechen.",
    lastRoundDaysAgo: 65,
    closedRounds: 2,
    level: 3.0,
    rise: 0.25,
    strong: ["governance", "resilience"],
    weak: ["adaptability"],
    focus: ["adaptability"],
    runs: [
      {
        experiment: "Zwei Wochen, eine Entscheidung",
        owner: 2,
        every: 7,
        checkIns: [["on_track", "Der Versuch läuft in zwei Teams."]],
        nextCheckInIn: -16,
        steps: 1,
      },
      {
        experiment: "Jeder Ablauf hat einen Namen",
        owner: 0,
        every: 14,
        checkIns: [["on_track", null]],
        finishedDaysAgo: 40,
        outcome: "worked",
        learning: "Eine Liste mit Namen reicht, ein eigenes Werkzeug brauchen wir nicht.",
      },
    ],
  },
  {
    name: "Nachbarschaftsnetz Fantasiedorf",
    seats: 5,
    people: ["Rosa Gartenzaun", "Mateo Hausflur", "Wilma Klingelschild", "Ole Treppenhaus"],
    invited: [{ name: "Nuria Dachluke", daysAgo: 4 }],
    lastRoundDaysAgo: 33,
    closedRounds: 2,
    level: 2.0,
    rise: 0.45,
    strong: ["people", "adaptability"],
    weak: ["assets", "resilience"],
    runs: [
      {
        experiment: "Doppelt so viel, halb so viel",
        owner: 1,
        every: 7,
        checkIns: [["stuck", "Im Sommer hatten wir dafür keine Zeit."]],
        finishedDaysAgo: 28,
        outcome: null,
        learning: "Wir versuchen es noch einmal, wenn mehr Leute da sind.",
      },
    ],
  },
  {
    name: "Studio Alleinunterwegs",
    seats: 1,
    people: ["Nele Einfall"],
    notes: "Eine Person, viele KI-Agenten.",
    lastRoundDaysAgo: 40,
    closedRounds: 2,
    level: 3.4,
    rise: 0.3,
    strong: ["execution", "adaptability"],
    weak: ["resilience"],
    focus: ["resilience"],
  },
  {
    name: "Klimabüro Irgendwo",
    seats: 6,
    people: ["Juna Windrad", "Karim Sonnendach", "Lotte Moosgrün", "Bela Regentonne", "Frieda Komposthaufen"],
    paused: true,
    notes: "Pausiert wegen Umzug, meldet sich im Frühjahr.",
    lastRoundDaysAgo: 105,
    closedRounds: 2,
    level: 2.6,
    rise: 0.15,
    strong: ["direction"],
    weak: ["execution"],
  },
  {
    name: "Radwerkstatt Musterhausen",
    seats: 5,
    people: [],
    invited: [{ name: "Malte Speichenrad", daysAgo: 2 }],
    createdDaysAgo: 2,
    closedRounds: 0,
    level: 2.5,
    rise: 0,
    strong: [],
    weak: [],
  },
];
