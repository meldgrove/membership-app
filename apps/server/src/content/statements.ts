import type { Dimension, LocalizedText } from "@membership/shared/dimensions";

/**
 * The first questionnaire: four statements per dimension. Each describes what
 * people do, not what they know. Admins change them in the admin app.
 */
export const DEFAULT_STATEMENTS: Record<Dimension, LocalizedText[]> = {
  direction: [
    {
      de: "Wir entscheiden anhand unseres Ziels, wofür wir KI einsetzen und wofür nicht.",
      en: "We use our purpose to decide what we use AI for and what we don't.",
    },
    {
      de: "Die Leitung nutzt KI selbst für ihre eigene Arbeit.",
      en: "Our leadership uses AI for its own work.",
    },
    {
      de: "Wir planen Zeit und Geld für KI fest ein.",
      en: "We set aside time and money for AI.",
    },
    {
      de: "Wir prüfen regelmäßig, ob KI unsere Wirkung verbessert.",
      en: "We regularly check whether AI improves our impact.",
    },
  ],
  execution: [
    {
      de: "Wir erledigen wiederkehrende Aufgaben gemeinsam mit KI.",
      en: "We do recurring tasks together with AI.",
    },
    {
      de: "Wir nutzen KI-Abläufe, die jemand anderes im Team entwickelt hat.",
      en: "We use AI workflows that someone else on the team developed.",
    },
    {
      de: "Wir legen bei jedem KI-Ablauf fest, was die KI macht und was ein Mensch prüft.",
      en: "For every AI workflow, we define what AI does and what a person checks.",
    },
    {
      de: "Wir bauen Abläufe für KI neu auf, statt alte Schritte nur schneller zu machen.",
      en: "We redesign workflows for AI instead of only speeding up the old steps.",
    },
  ],
  governance: [
    {
      de: "Wir nutzen für die Arbeit nur freigegebene KI-Werkzeuge.",
      en: "We only use approved AI tools for work.",
    },
    {
      de: "Wir geben nur Daten in KI-Werkzeuge ein, die dafür erlaubt sind.",
      en: "We only enter data into AI tools that is allowed there.",
    },
    {
      de: "Für jeden KI-Ablauf und jeden KI-Agenten ist eine bestimmte Person verantwortlich.",
      en: "A specific person is responsible for every AI workflow and AI agent.",
    },
    {
      de: "Entscheidungen, die Menschen betreffen, trifft bei uns immer ein Mensch.",
      en: "A person always makes the decisions that affect people.",
    },
  ],
  people: [
    {
      de: "Alle arbeiten mit einem KI-Assistenten, der zu ihren Aufgaben passt.",
      en: "Everyone works with an AI assistant that suits their tasks.",
    },
    {
      de: "Wir nehmen uns Arbeitszeit, um Neues mit KI auszuprobieren.",
      en: "We take working time to try new things with AI.",
    },
    {
      de: "Wir zeigen einander, wie wir mit KI arbeiten.",
      en: "We show each other how we work with AI.",
    },
    {
      de: "Wir sprechen offen über Sorgen und Grenzen beim Einsatz von KI.",
      en: "We talk openly about concerns and limits when using AI.",
    },
  ],
  assets: [
    {
      de: "Wir halten wichtiges Wissen so fest, dass alle es finden.",
      en: "We write down important knowledge where everyone can find it.",
    },
    {
      de: "Unsere KI-Assistenten arbeiten mit unserem gemeinsamen, aktuellen Wissen.",
      en: "Our AI assistants work with our shared, up-to-date knowledge.",
    },
    {
      de: "Wir entscheiden bewusst, was uns gehören muss und was wir mieten oder teilen.",
      en: "We decide deliberately what we must own and what we rent or share.",
    },
    {
      de: "Wir nutzen, was andere Organisationen schon entwickelt haben, und teilen selbst.",
      en: "We use what other organizations have already built, and share our own work.",
    },
  ],
  adaptability: [
    {
      de: "Wir ändern unsere Arbeitsweise, wenn wir etwas Besseres gefunden haben.",
      en: "We change how we work when we have found something better.",
    },
    {
      de: "Wir beenden Versuche, die nicht funktionieren, und sprechen darüber.",
      en: "We stop experiments that don't work, and talk about them.",
    },
    {
      de: "Teams probieren Neues aus, ohne auf eine lange Freigabe zu warten.",
      en: "Teams try new things without waiting for a long approval.",
    },
    {
      de: "Wir bewältigen deutlich mehr oder weniger Arbeit, ohne dass etwas zusammenbricht.",
      en: "We handle much more or much less work without things breaking down.",
    },
  ],
  resilience: [
    {
      de: "Wir haben ausprobiert, einen wichtigen KI-Ablauf mit einem anderen Anbieter zu nutzen.",
      en: "We have tried running an important AI workflow with another provider.",
    },
    {
      de: "Wir exportieren unsere wichtigsten Daten regelmäßig aus den Werkzeugen, die wir nutzen.",
      en: "We regularly export our most important data from the tools we use.",
    },
    {
      de: "Wir schützen unsere Konten mit einem zweiten Faktor oder einem Passkey.",
      en: "We protect our accounts with a second factor or a passkey.",
    },
    {
      de: "Wir üben, was wir tun, wenn ein wichtiges Werkzeug ausfällt oder jemand fehlt.",
      en: "We practice what we do when an important tool fails or someone is missing.",
    },
  ],
};
